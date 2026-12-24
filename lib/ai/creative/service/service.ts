// AI 포스터 서버의 문지기. 유료 호출은 반드시 start() 를 거칩니다.
//
// 순서: 스위치 → 출처 → 로그인 → 허용 계정 → 입력 → 연결 준비 → 원본 작업의 주인 → 비용 예약 → 호출 1회
// 하나라도 실패하면 호출하지 않습니다. 자동 재시도는 없습니다.
import { randomUUID } from "node:crypto"
import { isTrustedAiOrigin } from "@/lib/ai/aiRequest"
import { CREATIVE_KINDS, RESERVE_USD, type CreativeKind } from "./costs"
import { ACTIVE_MS, type Job, type JobStatus, type Ledger } from "./ledger"
import { enabledEnvironment, isReady, readSettings, type CreativeEnvironment, type Env } from "./settings"
import { KEEP_MS } from "./storage"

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
  failed: [502, "만들지 못했어요. 비용은 들지 않았어요."],
  "failed-paid": [502, "만들지 못했어요. 이번 시도는 횟수에 포함돼요."],
  unknown: [502, "결과를 확인하지 못했어요. 다시 만들기 전에 잠시 후 확인해 주세요."],
  unavailable: [503, "잠시 후 다시 시도해 주세요."],
} as const satisfies Record<string, readonly [number, string]>

type Code = keyof typeof denied
export type Denied = { ok: false; code: Code; status: number; message: string }

const deny = (code: Code): Denied => ({ ok: false, code, status: denied[code][0], message: denied[code][1] })

/** 비용을 정확히 아는 실패. costUsd 가 0이면 예약을 취소하고 횟수도 돌려줍니다. */
export class CreativeJobError extends Error {
  readonly costUsd: number
  constructor(costUsd: number) {
    super("creative job failed")
    this.costUsd = costUsd
  }
}

export type Outcome =
  | { status: "succeeded" | "failed"; costUsd: number | null }
  | { status: "unknown" }

const isCost = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0

/** 화면에 보내도 되는 값만. 비용, 저장 위치, 공급자 번호는 뺍니다. */
function publicJob(job: Job, now: number) {
  const unfinished = job.status === "reserved" || job.status === "submitted"
  return {
    id: job.id,
    kind: job.kind,
    status: unfinished && now - job.createdAt > ACTIVE_MS ? ("unknown" as const) : job.status,
    parentId: job.parent,
    createdAt: new Date(job.createdAt).toISOString(),
  }
}

export type CreativeServices = {
  env: Env
  userId: () => Promise<string | null | undefined>
  ledger: (environment: CreativeEnvironment) => Ledger
  now?: () => number
}

const OPEN: readonly JobStatus[] = ["reserved", "submitted", "unknown"]

export function createCreativeService({ env, userId, ledger: openLedger, now = Date.now }: CreativeServices) {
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
    status: (request: Request) =>
      guarded("status", async () => {
        const user = await enter(request)
        if (!user.ok) return user
        if (!isReady(env)) return { ok: true as const, available: false as const }
        const { used, spentUsd, active } = await openLedger(user.environment).usage(user.id)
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
          active: active && publicJob(active, now()),
        }
      }),

    job: (request: Request, id: string) =>
      guarded("job", async () => {
        const user = await enter(request)
        if (!user.ok) return user
        if (!/^\d{1,18}$/.test(id)) return deny("not-found")
        if (!env.DATABASE_URL) return deny("not-ready")
        const job = await openLedger(user.environment).get(user.id, id)
        return job ? { ok: true as const, job: publicJob(job, now()) } : deny("not-found")
      }),

    /**
     * 비용을 예약하고 submit 을 딱 한 번 부릅니다. submit 은 접수 번호를 돌려줘야 합니다.
     * 같은 key 로 다시 부르면 submit 없이 기존 작업을 돌려줍니다(created: false).
     */
    start: (
      request: Request,
      input: { kind: CreativeKind; key: string; parentId?: string },
      submit: (job: Job) => Promise<{ providerId: string }>,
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

        let providerId: string
        try {
          providerId = (await submit(job)).providerId
        } catch (error) {
          const cost = error instanceof CreativeJobError && isCost(error.costUsd) ? error.costUsd : null
          // 비용을 모르면 돈이 들었을 수 있으므로 예약을 풀지 않습니다.
          await service.finish(
            user.id,
            job.id,
            cost === null ? { status: "unknown" } : { status: "failed", costUsd: cost },
          )
          return deny(cost === null ? "unknown" : cost === 0 ? "failed" : "failed-paid")
        }
        await ledger.update(user.id, job.id, ["reserved"], { status: "submitted", providerId })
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
        return await openLedger(environment).update(ownerId, id, OPEN, { status, costUsd: cost })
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
