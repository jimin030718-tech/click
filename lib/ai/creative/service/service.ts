// AI 포스터 서버의 문지기. 유료 호출은 반드시 start() 를 거칩니다.
//
// 순서: 스위치 → 출처 → 로그인 → 허용 계정 → 입력 → 연결 준비 → 원본 작업의 주인 → 비용 예약 → 호출 1회
// 하나라도 실패하면 호출하지 않습니다. 자동 재시도는 없습니다.
import { randomUUID } from "node:crypto"
import { isTrustedAiOrigin } from "@/lib/ai/aiRequest"
import { CREATIVE_KINDS, RESERVE_USD, type CreativeKind } from "./costs"
import type { Generator } from "./generate"
import { InputError, readInput } from "./input"
import { ACTIVE_MS, isUnfinished, type Job, type JobStatus, type Ledger } from "./ledger"
import { enabledEnvironment, isReady, readSettings, type CreativeEnvironment, type Env } from "./settings"
import { cleanUp, KEEP_MS, KEEP_PROJECTS, type CreativeStorage } from "./storage"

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
  copy: "상품명과 가격을 확인하지 못했어요. ‘포스터에 넣을 문구’에 한 줄씩 적어 주세요.",
  plan: "이 내용으로는 디자인을 정하지 못했어요. 메뉴와 가격, 분위기를 조금 다르게 적어 주세요.",
  storage: "결과를 보관할 곳에 문제가 있어 그리기 전에 멈췄어요. 잠시 후 다시 시도해 주세요.",
  provider: "AI 서비스가 요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.",
  rejected: "AI 서비스가 이 내용으로는 그릴 수 없다고 답했어요. 내용이나 사진을 바꿔 주세요.",
  image: "완성된 그림에 문제가 있어 사용할 수 없었어요.",
  unclear: "AI 서비스의 응답을 받지 못했어요.",
  late: "결과를 제때 받지 못했어요.",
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
const FILES = ["poster.png", "preview.webp"]

export function createCreativeService({
  env,
  userId,
  ledger: openLedger,
  storage: openStorage = () => null,
  generator: openGenerator,
  now = Date.now,
}: CreativeServices) {
  const kept = (job: Job) =>
    job.kind === "generate" && job.status === "succeeded" && !job.purged && now() - job.createdAt <= KEEP_MS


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

  // 오류 내용에는 접속 정보가 섞일 수 있어 단계만 기록합니다.
  async function guarded<T>(stage: string, run: () => Promise<T>): Promise<T | Denied> {
    try {
      return await run()
    } catch {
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
        const [{ used, spentUsd, active }, projects] = await Promise.all([
          ledger.usage(user.id),
          ledger.projects(user.id),
        ])
        const kinds = CREATIVE_KINDS.map((kind) => {
          const limit = user.settings.limits[kind]
          return [
            kind,
            {
              limit,
              remaining: Math.max(0, limit - used[kind]),
              budgetLeft: spentUsd + RESERVE_USD[kind] <= user.settings.budgetUsd + 1e-9,
            },
          ] as const
        })
        return {
          ok: true as const,
          available: true as const,
          usage: Object.fromEntries(kinds),
          // 접수 전에 멈춘 오래된 작업은 더 확인할 것이 없어 뺍니다.
          active:
            active && (active.providerId || now() - active.createdAt <= ACTIVE_MS) ? publicJob(active, now()) : null,
          posters: projects.filter(kept).slice(0, KEEP_PROJECTS).map((job) => publicJob(job, now())),
          keep: { count: KEEP_PROJECTS, days: KEEP_MS / 86_400_000 },
        }
      }),

    job: (request: Request, id: string) =>
      guarded("job", async () => {
        const user = await enter(request)
        if (!user.ok) return user
        if (!/^\d{1,18}$/.test(id)) return deny("not-found")
        if (!env.DATABASE_URL) return deny("not-ready")
        const ledger = openLedger(user.environment)
        const job = await ledger.get(user.id, id)
        if (!job) return deny("not-found")
        const storage = openStorage()
        if (!isUnfinished(job.status) || job.kind !== "generate" || !storage || !openGenerator)
          return { ok: true as const, job: publicJob(job, now()) }
        try {
          const saved = await openGenerator(storage).advance(job, ledger, user.id, (outcome) =>
            service.finish(user.id, id, outcome),
          )
          if (saved) await cleanUp(ledger, storage, user.id, now())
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
        try {
          const input = await readInput(request)
          return await service.start(request, { kind: "generate", key: input.key }, openGenerator(storage).submit(input))
        } catch (error) {
          if (error instanceof InputError) return { ...deny("invalid"), message: error.message }
          throw error
        }
      }),

    /** 주인에게만 이미지 내용을 전달합니다. 저장소 주소는 알려 주지 않습니다. */
    file: (request: Request, id: string, name: string) =>
      guarded("file", async () => {
        const user = await enter(request)
        if (!user.ok) return user
        if (!/^\d{1,18}$/.test(id) || !FILES.includes(name)) return deny("not-found")
        const storage = openStorage()
        if (!env.DATABASE_URL || !storage) return deny("not-ready")
        const job = await openLedger(user.environment).get(user.id, id)
        const file = job && kept(job) ? await storage.read(job.project, name) : null
        return file ? { ok: true as const, file, name } : deny("not-found")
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
          if (
            !parent ||
            parent.kind !== "generate" ||
            parent.status !== "succeeded" ||
            parent.purged ||
            now() - parent.createdAt > KEEP_MS
          )
            return deny("not-found")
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

/** 이미지를 나눠 보냅니다. 포스터는 5~7MB라 한 번에 보내는 제한(4.5MB)을 넘습니다. */
export function toFileResponse(
  result: { ok: true; file: { stream: ReadableStream<Uint8Array>; contentType: string }; name: string } | Denied,
  download: boolean,
) {
  if (!result.ok) return toResponse(result)
  return new Response(result.file.stream, {
    headers: {
      "Content-Type": result.file.contentType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      ...(download ? { "Content-Disposition": 'attachment; filename="CLICK-poster.png"' } : {}),
    },
  })
}
