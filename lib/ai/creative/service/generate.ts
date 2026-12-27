// 포스터 생성: 기획(Helium) → 검사 → fal 대기열 접수, 그리고 완료된 결과 마무리. ⚠️ 서버 코드에서만 import 하세요.
//
// 유료 호출은 submit 안에서만, 기획 1회와 이미지 1회입니다. 마무리는 몇 번을 다시 해도 비용이 들지 않습니다.
import { downloadFalResult, FalResultDownloadError } from "@/lib/ai/downloadFalResult"
import { liveCampaign } from "../liveCampaign.mjs"
import { createHash } from "node:crypto"
import { campaign } from "../campaign.mjs"
import { createFalQueue, FILE_SECONDS, QueueRejected } from "./falQueue"
import { editSteps, posterPreview } from "./edit"
import { changePrompt, planChange, readChange, type ChangeOrder, type StoredChange } from "./change"
import { mergeChange } from "./mergeChange"
import { createTransport, imageRequest, type PlanUsage } from "../transport.mjs"
import type { CreativeInput } from "./input"
import { planFailureReasons } from "./planLog"
import { ACTIVE_MS, CLAIM_MS, type Job, type Ledger } from "./ledger"
import { CreativeJobError, type Outcome, type Reason } from "./service"
import { readAll, type CreativeStorage } from "./storage"

export type Generator = ReturnType<typeof createGenerator>

// fal 이 결과 이미지를 지우는 시각. 그 뒤에는 다시 받아 볼 이유가 없습니다.
const RESULT_MS = FILE_SECONDS * 1000

const add = (a: number | null | undefined, b: number | null) =>
  typeof a === "number" && typeof b === "number" ? Number((a + b).toFixed(9)) : null

// 기획 비용: 부르지 않았거나 공급자가 거절했으면 0, 응답에 금액이 없으면 모름(null)
function planCost(usage: PlanUsage) {
  if (!usage.llmCalls) return 0
  if (typeof usage.falLlmCostUSD === "number") return usage.falLlmCostUSD
  return usage.http && usage.http >= 400 && usage.http !== 408 && usage.http !== 422 ? 0 : null
}

export function createGenerator({
  resume17,
  engine = "legacy",
  audit = false,
  falKey,
  storage,
  send = fetch,
  download = async (url: string) => (await downloadFalResult(url, { maxBytes: 12_000_000, timeoutMs: 25_000 })).bytes,
  now = Date.now,
}: {
  audit?: boolean
  resume17?: (memo: string) => Promise<unknown>
  engine?: "legacy" | "15c"
  falKey: string
  storage: CreativeStorage
  send?: typeof fetch
  download?: (url: string) => Promise<Buffer>
  now?: () => number
}) {
  const queue = createFalQueue(falKey, send)
  const edits = editSteps({ queue, storage, audit })

  // 받은 그림을 검사하고 저장합니다. 쓸 수 없는 그림이면 이유를 돌려주고, 저장소 오류는 그대로 던집니다.
  async function storePoster(job: Job, [received, ...others]: Buffer[]): Promise<Reason | undefined> {
    if (!received || others.length) return "image"
    const width = received.readUInt32BE(16)
    const height = received.readUInt32BE(20)
    if (Math.abs(width / height - 0.75) > 0.025 || width * height > 6_000_000 || height < 1500) return "image"
    // 말로 고친 그림이면 바뀐 부분만 바탕 그림에 합친 것이 포스터입니다.
    const change = await readChange(storage, job.project)
    let poster = received
    if (change) {
      const before = await readAll(storage, job.project, "before.png")
      if (!before) return "image"
      const merged = await mergeChange(before, received, change.boxes, change.texts).catch(() => ({ problem: "image" as const }))
      if ("problem" in merged) return merged.problem
      poster = merged.image
    }
    const preview = await posterPreview(poster)
    // 저장 도중 멈춘 작업을 이어받으면 같은 그림을 다시 쓰므로 덮어써도 됩니다.
    await storage.save(job.project, "poster.png", poster, { replace: true })
    await storage.save(job.project, "preview.webp", preview, { replace: true })
  }

  return {
    submitSplit: edits.submitSplit,
    submitText: edits.submitText,

    submit: (input: CreativeInput) => async (job: Job) => {
      const usage = { llmCalls: 0, imageCalls: 0, layerCalls: 0 } as Parameters<typeof campaign>[0]["usage"]
      const report: Record<string, unknown> = audit ? { memo: input.memo, copy: input.copy } : {}
      const saveReport = async () => {
        if (audit) await storage.save(job.project, "planning.json", JSON.stringify({
          ...report, usage, elapsedMs: now() - job.createdAt
        }, null, 2), { replace: true })
      }
      let copy = input.copy
      let review: unknown
      let providerId: string | undefined
      const planUsd = () => planCost(usage)
      try {
        const savedPlan = await resume17?.(input.memo)
        if (resume17 && (!savedPlan || !audit || engine !== "15c" || input.photo || input.logo))
          throw new CreativeJobError(0, "plan")
        const plan = engine === "15c" ? liveCampaign : campaign
        await plan({
          ...(resume17 && { savedPlan }),
          config: { fal: falKey, keepRequests: false },
          memo: input.memo,
          copy,
          photo: input.photo,
          logo: input.logo,
          usage,
          send,
          stage: () => {},
          save: (name, value) => {
            if (name === "review") review = value
            // 규칙으로 바꾼 항목의 종류만 남깁니다. 사용자 글은 남기지 않습니다.
            if (name === "reader" && (value as string[]).length) console.warn("creative reader fallback", { kinds: value })
            if (audit && ["heliumRaw", "plan", "review"].includes(name)) report[name] = value
          },
          onCopy: (text) => {
            copy = text
          },
          async deliver(request) {
            // 기획 글을 고쳐서 계속할 때도 이유를 남깁니다. 분류와 검사어만 나갑니다.
            const reasons = planFailureReasons(review, "")
            if (reasons) console.warn("creative plan trimmed", { reasons })
            if (resume17) {
              if (createHash("sha256").update(JSON.stringify(request)).digest("hex") !== "f4d5bb8bc7f6557181f53618e39a57bd7209f1748b19154dc0b483d236615cf8")
                throw new CreativeJobError(0, "plan")
            }
            // 저장소가 고장 났으면 더 비싼 이미지 호출 전에 멈춥니다.
            try {
              if (audit) {
                report.prompt = request.body.prompt
                if (!input.photo && !input.logo) report.request = request
                await saveReport()
              }
              await storage.save(job.project, "project.json", JSON.stringify({ version: 1, copy, logo: Boolean(input.logo) }))
            } catch {
              throw new CreativeJobError(planUsd(), "storage")
            }
            // 로컬 첫 실험은 기획 실비를 확인하고 2K 이미지에 최소 $0.20의 여유를 둔다.
            if (audit && (planUsd() ?? Infinity) > 0.05) throw new CreativeJobError(planUsd(), "plan")
            try {
              providerId = await queue.submit(request)
            } catch (error) {
              if (error instanceof QueueRejected) throw new CreativeJobError(planUsd(), "provider")
              throw new CreativeJobError(null, "unclear")
            }
          },
        })
      } catch (error) {
        if (audit) report.failure = error instanceof CreativeJobError ? error.reason : "planning"
        if (audit) await saveReport().catch(() => {})
        if (error instanceof CreativeJobError) throw error
        const text = error instanceof Error ? error.message : ""
        const planned = usage.falLlmCostUSD !== undefined
        if (planned) console.error("creative plan rejected", { reasons: planFailureReasons(review, text) })
        throw new CreativeJobError(planUsd(), !planned ? "provider" : text.includes("직접 지정") ? "copy" :
          text.includes("사실") ? "facts" : "plan")
      }
      if (!providerId) throw new CreativeJobError(null, "unclear")
      return { providerId, planUsd: planUsd() }
    },

    /** 말로 고치기. ⚠️ 유료: 자리 정하기 1회, 그릴 수 있을 때만 이미지 1회 */
    submitChange: (order: ChangeOrder) => async (job: Job) => {
      const usage: PlanUsage = { llmCalls: 0 }
      const io = createTransport(
        { fal: falKey, keepRequests: false, provider: "fal-openrouter", model: "google/gemini-helium" }, send,
      )
      const stop = (reason: Reason) => {
        console.warn("creative change stopped", { reason })
        return new CreativeJobError(planCost(usage), reason)
      }
      let plan: Awaited<ReturnType<typeof planChange>>
      try {
        plan = await planChange(io, order, usage)
      } catch {
        // 답은 왔는데 읽을 수 없으면 자리를 못 정한 것이고, 답이 없으면 서비스 문제입니다.
        throw stop(usage.falLlmCostUSD === undefined ? "provider" : "change-spot")
      }
      if (typeof plan === "string") throw stop(plan)
      const { boxes, texts } = plan
      try {
        const stored: StoredChange = { version: 1, boxes, texts }
        await storage.save(job.project, "before.png", order.base)
        await storage.save(job.project, "project.json", JSON.stringify({ version: 1, copy: order.copy, logo: order.logo }))
        await storage.save(job.project, "change.json", JSON.stringify(stored))
      } catch {
        throw stop("storage")
      }
      const image = "data:image/png;base64," + order.base.toString("base64")
      try {
        const providerId = await queue.submit(imageRequest(changePrompt(plan), image, { fullCanvas: true }), 60_000)
        return { providerId, planUsd: planCost(usage) }
      } catch (error) {
        if (error instanceof QueueRejected) throw new CreativeJobError(planCost(usage), "provider")
        throw new CreativeJobError(null, "unclear")
      }
    },

    /**
     * 접수한 작업이 끝났는지 확인하고, 끝났으면 받아서 저장합니다. 새로 저장했으면 true
     * gone: 원본 포스터가 이미 지워짐. 저장하지 않고 비용만 정산합니다.
     */
    async advance(
      job: Job,
      ledger: Ledger,
      userId: string,
      finish: (outcome: Outcome) => Promise<boolean>,
      gone = false,
    ) {
      if (!job.providerId || (job.status !== "submitted" && job.status !== "finalizing")) return false
      if (job.status === "finalizing" && now() - (job.claimedAt ?? 0) * 1000 < CLAIM_MS) return false

      const state = await queue.state(job.providerId)
      if (state === "waiting") {
        if (now() - job.createdAt > ACTIVE_MS) await finish({ status: "unknown", reason: "late" })
        return false
      }
      if (!(await ledger.claim(userId, job.id))) return false

      const result = state === "missing" ? { state } : await queue.result(job.providerId)
      switch (result.state) {
        case "retry":
          return false // 3분 뒤 다시 확인
        case "missing":
          await finish({ status: "unknown", reason: "late" })
          return false
        case "rejected":
          await finish({ status: "failed", costUsd: null, reason: "rejected" })
          return false
        case "not-billed":
          await finish({ status: "failed", costUsd: job.planUsd ?? null, reason: "provider" })
          return false
      }
      const costUsd = add(job.planUsd, result.costUsd)
      if (audit) {
        const name = job.kind === "generate" ? "usage.json" : `usage-${job.id}.json`
        await storage.save(job.project, name, JSON.stringify({
          kind: job.kind,
          planUsd: job.planUsd, imageUsd: result.costUsd, costUsd, elapsedMs: now() - job.createdAt,
          tokens: result.tokens
        }, null, 2), { replace: true }).catch(() => {})
      }
      const unusable: Reason = job.kind === "generate" ? "image" : job.kind
      const broken = (reason: Reason = unusable) => finish({ status: "failed", costUsd, reason }).then(() => false)
      if (gone) return broken("gone")
      if (!result.urls.length || result.urls.length > 6) return broken()

      let files: Buffer[]
      try {
        files = await Promise.all(result.urls.map(download))
      } catch (error) {
        const code = error instanceof FalResultDownloadError ? error.code : ""
        if (["INVALID_URL", "INVALID_IMAGE", "TOO_LARGE"].includes(code)) return broken()
        if (now() - job.createdAt > RESULT_MS) {
          await finish({ status: "failed", costUsd, reason: "late" })
          return false
        }
        throw error // 잠깐의 연결 문제: 3분 뒤 다시 받음
      }
      const store = { generate: storePoster, split: edits.storeLayers, text: edits.storeText }[job.kind]
      const problem = await store(job, files)
      return problem ? broken(problem) : finish({ status: "succeeded", costUsd })
    },
  }
}
