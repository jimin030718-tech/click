// AI 포스터 서버의 문지기. 유료 호출은 반드시 start() 를 거칩니다.
//
// 순서: 스위치 → 출처 → 로그인 → 허용 계정 → 입력 → 연결 준비 → 원본 작업의 주인 → 비용 예약 → 호출 1회
// 하나라도 실패하면 호출하지 않습니다. 자동 재시도는 없습니다.
import { createHash, randomUUID, timingSafeEqual } from "node:crypto"
import sharp from "sharp"
import { isTrustedAiOrigin } from "@/lib/ai/aiRequest"
import { CREATIVE_KINDS, RESERVE_USD, type CreativeKind } from "./costs"
import {
  agreeText, checkText, openEdited, previewEdited, readEdit, readLayers, readSavedScene, renderEdited, saveScene, settleOrder,
} from "./edit"
import { readRequest, sameSize, TEXT_ONLY } from "./change"
import type { Generator } from "./generate"
import { InputError, readInput, readSmallJson } from "./input"
import { ACTIVE_MS, isUnfinished, type Job, type JobStatus, type Ledger } from "./ledger"
import { enabledEnvironment, localEnabled, hasLedger, isReady, readSettings, type CreativeEnvironment, type Env } from "./settings"
import { cleanAll, cleanUp, KEEP_MS, KEEP_PROJECTS, readAll, type CreativeStorage } from "./storage"

const denied = {
  off: [404, "찾을 수 없어요."],
  origin: [403, "허용되지 않은 요청 출처예요."],
  login: [401, "로그인하면 만들 수 있어요."],
  "not-allowed": [403, "지금은 초대된 계정만 쓸 수 있어요."],
  invalid: [400, "요청 내용을 확인해 주세요."],
  "not-ready": [503, "아직 준비 중이에요."],
  "not-found": [404, "작업을 찾을 수 없어요."],
  "key-reused": [409, "이미 다른 작업에 쓴 요청이에요. 새로 시작해 주세요."],
  busy: [409, "만들고 있는 포스터가 있어요."],
  working: [409, "이 포스터로 하고 있는 작업이 있어요. 끝난 뒤에 지워 주세요."],
  changed: [409, "편집한 내용이 바뀌었어요. 포스터를 다시 열어 주세요."],
  secret: [401, "허용되지 않은 요청이에요."],
  limit: [429, "오늘 횟수를 모두 썼어요. 내일 다시 만들 수 있어요."],
  budget: [429, "오늘 준비한 제작량이 끝났어요. 내일 다시 만들 수 있어요."],
  failed: [502, "만들지 못했어요."],
  "failed-paid": [502, "만들지 못했어요."],
  unknown: [502, "결과를 확인하지 못했어요."],
  unavailable: [503, "잠시 후 다시 시도해 주세요."],
} as const satisfies Record<string, readonly [number, string]>

type Code = keyof typeof denied
export type Denied = { ok: false; code: Code; status: number; message: string }

const deny = (code: Code): Denied => ({ ok: false, code, status: denied[code][0], message: denied[code][1] })

// 실패 이유별 안내. 장부에는 왼쪽의 짧은 이름만 남깁니다.
const reasons = {
  facts: "기획에서 상품 사실이나 디자인 지시를 검증하지 못해 이미지 전송 전에 중단했어요. 상품명, 가격, 행사 조건을 확인해 주세요.",
  copy: "상품명과 가격을 확인하지 못했어요. ‘포스터에 꼭 넣을 문구’에 한 줄씩 적어 주세요.",
  plan: "이 내용으로는 디자인을 정하지 못했어요. 상품명과 행사 조건을 한 줄씩 적고, 분위기는 짧게 설명해 주세요. 이미지 생성 전 멈췄어요.",
  storage: "결과를 보관할 곳에 문제가 있어 그리기 전에 멈췄어요. 잠시 후 다시 시도해 주세요.",
  provider: "AI 서비스가 요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.",
  rejected: "AI 서비스가 이 내용으로는 그릴 수 없다고 답했어요. 내용이나 사진을 바꿔 주세요.",
  image: "완성된 그림에 문제가 있어 사용할 수 없었어요.",
  unclear: "AI 서비스의 응답을 받지 못했어요.",
  late: "결과를 제때 받지 못했어요.",
  split: "편집용으로 깔끔하게 나누지 못했어요. 완성된 포스터는 그대로 저장할 수 있어요.",
  text: "새 글자가 원래 자리와 맞지 않아 쓸 수 없었어요. 지금 글자는 그대로예요.",
  gone: "원본 포스터가 지워져서 결과를 저장하지 못했어요.",
  "change-wide": "지금은 일부분만 고칠 수 있어요. 넣거나 뺄 것과 자리를 적어 주세요.",
  "change-text": TEXT_ONLY,
  "change-unclear": "무엇을 어디에 바꿀지 조금 더 적어 주세요. 예: 라떼 오른쪽에 딸기 두 개 넣어 줘.",
  "change-spot": "바꿀 자리를 정하지 못했어요. 넣거나 뺄 것과 자리를 조금 더 자세히 적어 주세요.",
  "change-none": "바뀐 곳을 찾지 못했어요. 넣거나 뺄 것을 조금 더 자세히 적어 주세요.",
} as const
export type Reason = keyof typeof reasons

/** 완성하지 못한 작업의 안내. 횟수가 어떻게 되는지까지 알려 줍니다. */
function explain(status: JobStatus, reason?: string) {
  const why = reasons[reason as Reason] ?? "포스터를 만들지 못했어요."
  return `${why} ${status === "cancelled" ? "오늘 횟수는 줄지 않았어요." : "이번 시도는 오늘 횟수에 포함돼요."}`
}

/** 실패. costUsd 가 0이면 예약을 취소하고 횟수도 돌려주며, null(모름)이면 예약액을 유지합니다. */
export class CreativeJobError extends Error {
  readonly costUsd: number | null
  readonly reason?: Reason
  constructor(costUsd: number | null, reason?: Reason) {
    super("creative job failed")
    this.costUsd = costUsd
    this.reason = reason
  }
}

export type Outcome =
  | { status: "succeeded"; costUsd: number | null }
  | { status: "failed"; costUsd: number | null; reason?: Reason }
  | { status: "unknown"; reason?: Reason }

const smallImage = async (bytes: Buffer) =>
  "data:image/webp;base64," +
  (await sharp(bytes).resize({ width: 480, withoutEnlargement: true }).webp({ quality: 85 }).toBuffer()).toString("base64")

const isCost = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0

/** 화면에 보내도 되는 값만. 비용, 저장 위치, 공급자 번호는 뺍니다. */
function publicJob(job: Job, now: number) {
  const status = isUnfinished(job.status) && now - job.createdAt > ACTIVE_MS ? "unknown" : job.status
  return {
    id: job.id,
    kind: job.kind,
    status,
    ...(status === "failed" || status === "cancelled" || status === "unknown"
      ? { message: explain(status, job.reason) }
      : {}),
    parentId: job.parent,
    createdAt: new Date(job.createdAt).toISOString(),
  }
}

export type CreativeServices = {
  env: Env
  userId: () => Promise<string | null | undefined>
  ledger: (environment: CreativeEnvironment) => Ledger
  /** 저장소와 생성기. 설정이 없으면 null */
  storage?: () => CreativeStorage | null
  generator?: (storage: CreativeStorage) => Generator
  now?: () => number
}

const OPEN: readonly JobStatus[] = ["reserved", "submitted", "finalizing", "unknown"]
const FILES =
  /^(poster\.png|preview\.webp|(part|reveal)-(background|decoration|product|companion|condition|title|price|logo)\.png|edit-\d{1,18}\.png|edited\.(png|webp))$/

// 만든 뒤 바뀌지 않는 그림과, 주소의 번호(?v=)로 내용이 정해지는 편집본 미리보기
const REUSABLE = /^(poster\.png|preview\.webp|(part|reveal)-[a-z]+\.png|edit-\d+\.png|edited\.webp)$/

/**
 * 브라우저가 보관한 그림을 다시 써도 되는지 비교하는 번호. 화면 속 그림(<img>)으로 부를 때만 붙입니다.
 * 주소를 직접 열거나 내려받을 때는 보관하지 않아, 로그아웃한 뒤 "뒤로"를 눌러도 남아 있지 않습니다.
 */
function fileTag(request: Request, project: string, name: string) {
  if (request.headers.get("sec-fetch-dest") !== "image" || !REUSABLE.test(name)) return undefined
  const version = name === "edited.webp" ? new URL(request.url).searchParams.get("v") : ""
  return `"${createHash("sha256").update(JSON.stringify([project, name, version])).digest("hex").slice(0, 24)}"`
}

/** 같은 포스터의 분리는 언제 눌러도 같은 요청 번호가 됩니다. 실패해서 다시 할 때만 번호가 바뀝니다. */
function splitKey(project: string, attempt: number) {
  const hash = createHash("sha256").update(`split:${project}:${attempt}`).digest("hex")
  return [hash.slice(0, 8), hash.slice(8, 12), hash.slice(12, 16), hash.slice(16, 20), hash.slice(20, 32)].join("-")
}

export function createCreativeService({
  env,
  userId,
  ledger: openLedger,
  storage: openStorage = () => null,
  generator: openGenerator,
  now = Date.now,
}: CreativeServices) {
  // 말로 고치기만 따로 끄는 스위치
  const canChange = env.CLICK_CREATIVE_CHANGE !== "off"

  const kept = (job: Job) =>
    job.kind === "generate" && job.status === "succeeded" && !job.purged && !job.hidden && now() - job.createdAt <= KEEP_MS

  async function enter(request: Request, { write = false } = {}) {
    const environment = enabledEnvironment(env)
    if (!environment) return deny("off")
    // 브라우저는 같은 사이트의 GET 에 Origin 을 붙이지 않으므로 바꾸는 요청에서만 확인합니다.
    if (write && !isTrustedAiOrigin(request, env)) return deny("origin")
    const id = await userId()
    if (!id) return deny("login")
    const settings = readSettings(env)
    if (!settings.allowedUsers.has(id)) return deny("not-allowed")
    return { ok: true as const, id, settings, environment }
  }

  /** 보관 중인 내 포스터 하나를 엽니다. 남의 포스터는 없는 포스터와 똑같이 답합니다. */
  async function enterPoster(request: Request, id: unknown, options?: { write: boolean }) {
    const user = await enter(request, options)
    if (!user.ok) return user
    if (typeof id !== "string" || !/^\d{1,18}$/.test(id)) return deny("not-found")
    const storage = openStorage()
    if (!isReady(env) || !storage || !openGenerator) return deny("not-ready")
    const ledger = openLedger(user.environment)
    const poster = await ledger.get(user.id, id)
    if (!poster || !kept(poster)) return deny("not-found")
    return { ...user, storage, ledger, poster, generator: openGenerator(storage) }
  }

  /**
   * 저장한 편집본의 번호. null 이면 편집하지 않은 포스터입니다.
   * 확인하지 못하면 undefined 이고, 화면은 원본을 편집본처럼 보여 주면 안 됩니다.
   */
  async function editedKey(storage: CreativeStorage | null, job: Job) {
    try {
      return storage ? ((await openEdited(storage, job.project))?.key ?? null) : undefined
    } catch {
      console.error("creative service failed", { stage: "edited" })
      return undefined
    }
  }

  /** 읽는 사이에 포스터가 지워졌으면 방금 저장한 파일까지 다시 지웁니다. */
  async function dropIfGone(ledger: Ledger, storage: CreativeStorage, owner: string, poster: Job) {
    const still = await ledger.get(owner, poster.id)
    if (still && kept(still)) return false
    await storage.remove(poster.project)
    return true
  }

  async function quotas(user: { id: string; settings: ReturnType<typeof readSettings> }, ledger: Ledger) {
    const { used, spentUsd, active, approved } = await ledger.usage(user.id)
    const usage = Object.fromEntries(
      CREATIVE_KINDS.map((kind) => {
        const limit = user.settings.limits[kind]
        return [
          kind,
          {
            limit,
            remaining: approved === false ? 0 : Math.max(0, limit - used[kind]),
            budgetLeft: spentUsd + RESERVE_USD[kind] <= user.settings.budgetUsd + 1e-9,
          },
        ] as const
      }),
    )
    // 접수 전에 멈춘 오래된 작업은 더 확인할 것이 없어 뺍니다.
    const open = active && (active.providerId || now() - active.createdAt <= ACTIVE_MS) ? active : null
    return { usage, active: open && publicJob(open, now()), approved }
  }

  // 오류 내용에는 접속 정보가 섞일 수 있어 단계만 기록합니다.
  async function guarded<T>(stage: string, run: () => Promise<T>): Promise<T | Denied> {
    try {
      return await run()
    } catch (error) {
      if (error instanceof InputError) return { ...deny("invalid"), message: error.message }
      console.error("creative service failed", { stage })
      return deny("unavailable")
    }
  }

  const service = {
    /** 실제 생성 화면을 보여 줄지. 문제가 있으면 기존 화면을 그대로 보여 줍니다. */
    async canUse() {
      try {
        const environment = enabledEnvironment(env)
        if (!environment || !isReady(env)) return false
        const id = await userId()
        return Boolean(id && readSettings(env).allowedUsers.has(id))
      } catch (error) {
        // Next.js 가 "이 화면은 요청마다 그려야 한다"고 알리는 신호는 삼키면 안 됩니다.
        if (error && typeof error === "object" && "digest" in error) throw error
        console.error("creative service failed", { stage: "access" })
        return false
      }
    },

    status: (request: Request) =>
      guarded("status", async () => {
        const user = await enter(request)
        if (!user.ok) return user
        if (!isReady(env)) return { ok: true as const, available: false as const }
        const ledger = openLedger(user.environment)
        const [{ usage, active, approved }, projects] = await Promise.all([quotas(user, ledger), ledger.projects(user.id)])
        const storage = openStorage()
        const integration = localEnabled(env) && env.CLICK_CREATIVE_INTEGRATION === "yes"
        const posters = await Promise.all(
          projects.filter(kept).slice(0, KEEP_PROJECTS).map(async (job) => ({
            ...publicJob(job, now()),
            ...(integration && storage && { memo: await readAll(storage, job.project, "planning.json")
              .then(bytes => bytes ? JSON.parse(bytes.toString()).memo as string | undefined : undefined).catch(() => undefined) }),
            edited: await editedKey(storage, job),
          })),
        )
        return {
          ok: true as const,
          available: true as const,
          ...(integration && { integration: true }),
          change: canChange,
          ...(approved !== undefined && { approved }),
          ...(localEnabled(env) && { local: true, audit: env.CLICK_CREATIVE_LOCAL_AUDIT === "yes" }),
          usage,
          active,
          posters,
          keep: { count: KEEP_PROJECTS, days: KEEP_MS / 86_400_000 },
        }
      }),

    job: (request: Request, id: string) =>
      guarded("job", async () => {
        const user = await enter(request)
        if (!user.ok) return user
        if (!/^\d{1,18}$/.test(id)) return deny("not-found")
        if (!hasLedger(env)) return deny("not-ready")
        const ledger = openLedger(user.environment)
        const job = await ledger.get(user.id, id)
        if (!job) return deny("not-found")
        const storage = openStorage()
        if (!isUnfinished(job.status) || !storage || !openGenerator)
          return { ok: true as const, job: publicJob(job, now()) }
        try {
          const parent = job.parent === null ? null : await ledger.get(user.id, job.parent)
          const saved = await openGenerator(storage).advance(
            job,
            ledger,
            user.id,
            (outcome) => service.finish(user.id, id, outcome),
            job.parent !== null && (!parent || parent.purged || parent.hidden === true),
          )
          if (saved && job.kind === "generate" && !(localEnabled(env) && env.CLICK_CREATIVE_INTEGRATION === "yes"))
            await cleanUp(ledger, storage, user.id, now())
        } catch {
          // 돈이 드는 일은 없으므로 상태를 그대로 두고 다음 확인 때 이어서 합니다.
          console.error("creative service failed", { stage: "advance" })
        }
        return { ok: true as const, job: publicJob((await ledger.get(user.id, id)) ?? job, now()) }
      }),

    /** 새 포스터 접수. 입력을 읽기 전에 자격부터 확인합니다. */
    create: (request: Request) =>
      guarded("create", async () => {
        const user = await enter(request, { write: true })
        if (!user.ok) return user
        const storage = openStorage()
        if (!isReady(env) || !storage || !openGenerator) return deny("not-ready")
        const input = await readInput(
          request,
          env.CLICK_CREATIVE_ENGINE === "legacy",
          env.CLICK_CREATIVE_READER === "rules" ? "rules" : "ai",
        )
        if (localEnabled(env) && env.CLICK_CREATIVE_INTEGRATION === "yes" && (input.photo || input.logo))
          throw new InputError("이번 검증에서는 외부 사진 전송이 잠겨 있어요. 첨부를 제거해 주세요.")
        return service.start(request, { kind: "generate", key: input.key }, openGenerator(storage).submit(input))
      }),

    /** 분리나 글자 수정 접수. 무료 검사를 모두 통과한 뒤에만 비용을 예약합니다. */
    edit: (request: Request) =>
      guarded("edit", async () => {
        const user = await enter(request, { write: true })
        if (!user.ok) return user
        const body = await readSmallJson(request)
        if (body.kind !== "split" && body.kind !== "text" && body.kind !== "change") return deny("invalid")
        if (body.kind === "change" && !canChange) return deny("off")
        const opened = await enterPoster(request, body.parentId, { write: true })
        if (!opened.ok) return opened
        const { ledger, poster, storage, generator } = opened

        // 말로 고치기: 원본은 그대로 두고, 고친 그림을 새 포스터(generate)로 만듭니다.
        if (body.kind === "change") {
          const key = typeof body.key === "string" ? body.key : ""
          const same = (await ledger.projects(user.id)).find((job) => job.key === key)
          if (same) return { ok: true as const, created: false, job: publicJob(same, now()) }
          if (body.consent !== "yes") throw new InputError("외부 AI 서비스로 보내는 것에 동의해 주세요.")
          const wish = readRequest(body.request)
          if (body.edited !== null && typeof body.edited !== "string") return deny("invalid")
          const [picture, meta] = await Promise.all([
            readAll(storage, poster.project, "poster.png"),
            readAll(storage, poster.project, "project.json"),
          ])
          if (!picture || !meta) return deny("not-found")
          let shown: Buffer<ArrayBufferLike> = picture
          if (body.edited !== null) {
            const edited = await openEdited(storage, poster.project)
            if (edited?.key !== body.edited) return deny("changed")
            shown = await renderEdited(storage, poster.project, edited)
          }
          const { copy, logo } = JSON.parse(meta.toString("utf8"))
          const order = { request: wish, base: await sameSize(shown, picture), copy: String(copy ?? ""), logo: logo === true }
          return service.start(request, { kind: "generate", key }, generator.submitChange(order))
        }

        const jobs = await ledger.children(user.id, poster.id)

        if (body.kind === "split") {
          const splits = jobs.filter((job) => job.kind === "split")
          const done = splits.find((job) => job.status === "succeeded")
          if (done) return { ok: true as const, created: false, job: publicJob(done, now()) }
          const existing = splits.find(job => isUnfinished(job.status) || job.status === "unknown" ||
            (localEnabled(env) && env.CLICK_CREATIVE_INTEGRATION === "yes"))
          if (existing) return { ok: true as const, created: false, job: publicJob(existing, now()) }
          if (body.consent !== "yes") throw new InputError("외부 AI 서비스로 보내는 것에 동의해 주세요.")
          const attempt = splits.filter((job) => !isUnfinished(job.status)).length
          const key = splitKey(poster.project, attempt)
          return service.start(request, { kind: "split", key, parentId: poster.id }, generator.submitSplit)
        }

        // 같은 번호로 다시 온 요청은 검사 없이 기존 작업을 돌려줍니다.
        const key = typeof body.key === "string" ? body.key : ""
        const same = jobs.find((job) => job.kind === "text" && job.key === key)
        if (same) return { ok: true as const, created: false, job: publicJob(same, now()) }
        if (body.consent !== "yes") throw new InputError("외부 AI 서비스로 보내는 것에 동의해 주세요.")
        const layers = await readLayers(storage, poster.project)
        if (!layers) return deny("not-found")
        const agreed = await agreeText(await checkText(storage, poster.project, layers, {
          part: body.part, value: body.value, scene: body.scene, redraw: body.redraw,
        }), { fit: body.fit, agreed: body.agreed, ghostConfirmed: body.ghostConfirmed })
        return service.start(request, { kind: "text", key, parentId: poster.id }, generator.submitText(agreed))
      }),

    /** 글자 수정 전 무료 검사. 예약도 저장도 하지 않습니다. */
    check: (request: Request) =>
      guarded("check", async () => {
        const user = await enter(request, { write: true })
        if (!user.ok) return user
        const body = await readSmallJson(request)
        const opened = await enterPoster(request, body.parentId, { write: true })
        if (!opened.ok) return opened
        const { storage, poster } = opened
        const layers = await readLayers(storage, poster.project)
        if (!layers) return deny("not-found")
        const { checked } = await checkText(storage, poster.project, layers, {
          part: body.part, value: body.value, scene: body.scene, redraw: body.redraw,
        })
        const { value, previous, ghost, ratio, wide, hiddenCrop } = checked
        return {
          ok: true as const,
          check: {
            value,
            previous,
            ghost: { verdict: ghost.verdict },
            ratio,
            hidden: await smallImage(hiddenCrop),
            wide: wide && {
              outside: wide.outside, overlaps: wide.overlaps, align: wide.align, preview: wide.preview, key: wide.key,
            },
          },
        }
      }),

    /** 편집에 필요한 모든 것. 아직 나누지 않았으면 layers 가 null 입니다. */
    project: (request: Request, id: string) =>
      guarded("project", async () => {
        const opened = await enterPoster(request, id)
        if (!opened.ok) return opened
        const { storage, ledger, poster } = opened
        const [{ usage, active }, jobs] = await Promise.all([
          quotas(opened, ledger),
          ledger.children(opened.id, poster.id),
        ])
        const mine = active?.parentId === poster.id ? active : null
        if (!jobs.some((job) => job.kind === "split" && job.status === "succeeded"))
          return { ok: true as const, usage, active: mine, layers: null }
        const [layers, scene, edits] = await Promise.all([
          readLayers(storage, poster.project),
          readSavedScene(storage, poster.project),
          Promise.all(
            jobs
              .filter((job) => job.kind === "text" && job.status === "succeeded")
              .map(async (job) => {
                const edit = await readEdit(storage, poster.project, job.id)
                if (!edit) return null
                const { id: part, value, previous, box, warnings } = edit
                return { key: job.id, part, value, previous, box, warnings }
              }),
          ),
        ])
        if (!layers) return deny("not-found")
        // 예전에 나눈 포스터는 처음 열 때 조각 순서를 원본과 맞춥니다. 못 해도 편집은 할 수 있습니다.
        let settled = layers
        if (!layers.ordered) {
          try {
            settled = await settleOrder(storage, poster.project, layers)
            if (await dropIfGone(ledger, storage, opened.id, poster)) return deny("not-found")
          } catch {
            console.error("creative service failed", { stage: "order" })
          }
        }
        const { width, height, parts, reveal } = settled
        return {
          ok: true as const,
          usage,
          active: mine,
          layers: { width, height, parts, reveal },
          scene,
          edits: edits.filter((edit) => edit !== null),
        }
      }),

    /** 편집 상태 저장. 마지막에 저장한 것이 남습니다. */
    save: (request: Request, id: string) =>
      guarded("save", async () => {
        const opened = await enterPoster(request, id, { write: true })
        if (!opened.ok) return opened
        const { storage, poster } = opened
        const body = await readSmallJson(request)
        const layers = await readLayers(storage, poster.project)
        if (!layers) return deny("not-found")
        await saveScene(storage, poster.project, layers, JSON.stringify(body))
        return { ok: true as const, saved: true, edited: (await openEdited(storage, poster.project))?.key ?? null }
      }),

    /** 포스터와 편집한 내용을 모두 지웁니다. 비용과 횟수 기록은 남습니다. */
    remove: (request: Request, id: string) =>
      guarded("remove", async () => {
        const opened = await enterPoster(request, id, { write: true })
        if (!opened.ok) return opened
        const { storage, ledger, poster } = opened
        if (!(await ledger.hide(opened.id, poster.id))) return deny("working")
        // 여기부터는 아무도 열 수 없습니다. 파일을 못 지웠으면 다음 정리 때 다시 지웁니다.
        try {
          await storage.remove(poster.project)
          await ledger.markPurged(poster.id)
        } catch {
          console.error("creative service failed", { stage: "remove-files" })
        }
        return { ok: true as const, deleted: true }
      }),

    /** 하루 1번 도는 정리. 사람이 아니라 Vercel Cron 이 부르며 운영에서만 됩니다. */
    cleanup: (request: Request) =>
      guarded("cleanup", async () => {
        const environment = enabledEnvironment(env)
        if (environment !== "production") return deny("off")
        const secret = env.CRON_SECRET ?? ""
        const digest = (value: string) => createHash("sha256").update(value).digest()
        const given = request.headers.get("authorization") ?? ""
        if (secret.length < 16 || !timingSafeEqual(digest(given), digest("Bearer " + secret))) return deny("secret")
        const storage = openStorage()
        if (!hasLedger(env) || !storage) return deny("not-ready")
        const result = await cleanAll(openLedger(environment), storage)
        console.info("creative cleanup", result)
        return result.failed ? deny("unavailable") : { ok: true as const, removed: result.removed }
      }),

    /**
     * 주인에게만 이미지 내용을 전달합니다. 저장소 주소는 알려 주지 않습니다.
     * 브라우저가 같은 그림을 이미 갖고 있으면(file: null) 주인만 확인하고 저장소는 읽지 않습니다.
     */
    file: (request: Request, id: string, name: string) =>
      guarded("file", async () => {
        const user = await enter(request)
        if (!user.ok) return user
        if (!/^\d{1,18}$/.test(id) || !FILES.test(name)) return deny("not-found")
        const storage = openStorage()
        if (!hasLedger(env) || !storage) return deny("not-ready")
        const ledger = openLedger(user.environment)
        const job = await ledger.get(user.id, id)
        if (!job || !kept(job)) return deny("not-found")
        const tag = fileTag(request, job.project, name)
        const same = tag !== undefined && (request.headers.get("if-none-match") ?? "").includes(tag)
        if (name === "edited.png" || name === "edited.webp") {
          const edited = await openEdited(storage, job.project)
          // 화면에서 본 편집본과 다른 그림을 주지 않습니다.
          if (!edited || edited.key !== new URL(request.url).searchParams.get("v")) return deny("changed")
          if (same) return { ok: true as const, file: null, name, tag }
          let image: Buffer
          if (name === "edited.png") image = await renderEdited(storage, job.project, edited)
          else {
            const preview = await previewEdited(storage, job.project, edited)
            if (preview.fresh && (await dropIfGone(ledger, storage, user.id, job))) return deny("not-found")
            image = preview.image
          }
          return {
            ok: true as const,
            file: {
              stream: new Blob([new Uint8Array(image)]).stream(),
              contentType: name === "edited.png" ? "image/png" : "image/webp",
              size: image.length,
            },
            name,
            tag,
          }
        }
        if (same) return { ok: true as const, file: null, name, tag }
        const file = await storage.read(job.project, name)
        return file ? { ok: true as const, file, name, tag } : deny("not-found")
      }),

    /**
     * 비용을 예약하고 submit 을 딱 한 번 부릅니다. submit 은 접수 번호를 돌려줘야 합니다.
     * 같은 key 로 다시 부르면 submit 없이 기존 작업을 돌려줍니다(created: false).
     */
    start: (
      request: Request,
      input: { kind: CreativeKind; key: string; parentId?: string },
      submit: (job: Job) => Promise<{ providerId: string; planUsd?: number | null }>,
    ) =>
      guarded("start", async () => {
        const user = await enter(request, { write: true })
        if (!user.ok) return user
        const { kind, key, parentId } = input
        const isGenerate = kind === "generate"
        if (
          !CREATIVE_KINDS.includes(kind) ||
          !/^[0-9a-f-]{36}$/.test(key) ||
          (isGenerate ? parentId !== undefined : !/^\d{1,18}$/.test(parentId ?? ""))
        )
          return deny("invalid")
        if (!isReady(env)) return deny("not-ready")

        const ledger = openLedger(user.environment)
        let project: string = randomUUID()
        if (parentId !== undefined) {
          const parent = await ledger.get(user.id, parentId)
          if (!parent || !kept(parent)) return deny("not-found")
          project = parent.project
        }

        const reserved = await ledger.reserve({
          userId: user.id,
          kind,
          key,
          project,
          parent: parentId ?? null,
          reserveUsd: RESERVE_USD[kind],
          dailyLimit: user.settings.limits[kind],
          budgetUsd: user.settings.budgetUsd,
        })
        if (!("job" in reserved)) return deny(reserved.result)
        const { job } = reserved
        if (reserved.result === "duplicate") {
          if (job.kind !== kind || job.parent !== (parentId ?? null)) return deny("key-reused")
          return { ok: true as const, created: false, job: publicJob(job, now()) }
        }

        // 예약하는 사이에 포스터를 지웠으면 유료 호출 전에 멈춥니다.
        if (parentId !== undefined) {
          const parent = await ledger.get(user.id, parentId)
          if (!parent || !kept(parent)) {
            await service.finish(user.id, job.id, { status: "failed", costUsd: 0, reason: "gone" })
            return deny("not-found")
          }
        }

        let submitted: Awaited<ReturnType<typeof submit>>
        try {
          submitted = await submit(job)
        } catch (error) {
          const known = error instanceof CreativeJobError ? error : null
          const cost = isCost(known?.costUsd) ? known.costUsd : null
          const reason = known?.reason ?? (cost === null ? "unclear" : undefined)
          // 비용을 모르면 돈이 들었을 수 있으므로 예약을 풀지 않습니다.
          await service.finish(
            user.id,
            job.id,
            cost === null ? { status: "unknown", reason } : { status: "failed", costUsd: cost, reason },
          )
          const code = cost === null ? "unknown" : cost === 0 ? "failed" : "failed-paid"
          return { ...deny(code), message: explain(cost === 0 ? "cancelled" : "failed", reason) }
        }
        await ledger.update(user.id, job.id, ["reserved"], {
          status: "submitted",
          providerId: submitted.providerId,
          planUsd: submitted.planUsd ?? null,
        })
        return { ok: true as const, created: true, job: publicJob({ ...job, status: "submitted" }, now()) }
      }),

    /**
     * 끝난 작업을 정산합니다. 서버 안에서만 부르고, userId 는 세션이나 장부에서 온 값이어야 합니다.
     * 한 번 정산한 작업은 다시 바뀌지 않습니다. 기록에 실패하면 예약액이 그대로 남아 예산을 넘지 않습니다.
     */
    async finish(ownerId: string, id: string, outcome: Outcome) {
      const environment = enabledEnvironment(env)
      if (!environment) return false
      const cost = outcome.status !== "unknown" && isCost(outcome.costUsd) ? outcome.costUsd : null
      const status: JobStatus =
        outcome.status !== "failed" ? outcome.status : cost === null ? "unknown" : cost === 0 ? "cancelled" : "failed"
      try {
        return await openLedger(environment).update(ownerId, id, OPEN, {
          status,
          costUsd: cost,
          ...("reason" in outcome && outcome.reason ? { reason: outcome.reason } : {}),
        })
      } catch {
        console.error("creative service failed", { stage: "finish" })
        return false
      }
    },
  }
  return service
}

/** 서비스 결과를 HTTP 응답으로 바꿉니다. 개인 정보라 어디에도 캐시하지 않습니다. */
export function toResponse(result: { ok: true } | Denied) {
  const headers = { "Cache-Control": "private, no-store" }
  if (result.ok) {
    const { ok: _ok, ...body } = result
    return Response.json(body, { headers })
  }
  return Response.json({ error: result.message, code: result.code }, { status: result.status, headers })
}

/**
 * 이미지를 나눠 보냅니다. 포스터는 5~7MB라 한 번에 보내는 제한(4.5MB)을 넘습니다.
 * 번호(tag)가 있으면 그 브라우저만 보관하되, 쓸 때마다 서버에 물어야 합니다(no-cache). 공용 캐시에는 저장하지 않습니다.
 */
export function toFileResponse(
  result:
    | { ok: true; file: { stream: ReadableStream<Uint8Array>; contentType: string } | null; name: string; tag?: string }
    | Denied,
  download: boolean,
) {
  if (!result.ok) return toResponse(result)
  const keep: Record<string, string> = result.tag
    ? { "Cache-Control": "private, no-cache", ETag: result.tag, Vary: "Cookie, Sec-Fetch-Dest" }
    : { "Cache-Control": "private, no-store" }
  if (!result.file) return new Response(null, { status: 304, headers: keep })
  return new Response(result.file.stream, {
    headers: {
      "Content-Type": result.file.contentType,
      ...keep,
      "X-Content-Type-Options": "nosniff",
      ...(download ? { "Content-Disposition": 'attachment; filename="CLICK-poster.png"' } : {}),
    },
  })
}
