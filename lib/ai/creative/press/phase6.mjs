import { randomUUID } from "node:crypto"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import sharp from "sharp"
import {
  createTransport,
  ensure,
  loadSettings,
  png,
  StudioError,
} from "../transport.mjs"
import { imageBrief } from "./brief.mjs"
import {
  createImageCampaign,
  directorRequest,
  planPhase5,
  validateArtDirections,
} from "./director.mjs"
import { phase6Briefs } from "./phase6Briefs.mjs"
import { buildPhase6ManualPlan } from "./phase6ManualPlan.mjs"

const briefData = (brief) => ({
  ...brief,
  synthetic: true,
  productPhotoProvided: false,
})

export async function runPhase6Batch(
  config,
  { send = fetch, root = ".tmp-press", manualPlan } = {},
) {
  const briefs = phase6Briefs
  const manual = manualPlan !== undefined
  ensure(
    config.provider === "fal-openrouter" &&
      config.model === "google/gemini-helium" &&
      config.fal &&
      config.llmLimit === (manual ? 0 : 1) &&
      config.imageLimit === briefs.length &&
      config.imageLimit <= 5 &&
      config.layerLimit === 0,
    "Phase 6은 승인된 fal Helium 1회 또는 수동 기획 0회, Nano Banana 3 이미지 5회, 레이어 분리 0회만 허용합니다.",
  )

  const timestamp = new Date().toISOString().replace(/[-:.TZ]/g, "")
  const runId = `phase6-${timestamp}-${randomUUID().slice(0, 8)}`
  const folder = join(root, runId)
  ensure(!existsSync(folder), "동일한 Phase 6 실행 폴더가 있어 중복 실행을 차단했습니다.")
  mkdirSync(folder, { recursive: true })
  const save = (path, value) =>
    writeFileSync(
      join(folder, path),
      Buffer.isBuffer(value) ? value : JSON.stringify(value, null, 2),
    )
  const planning = directorRequest(briefs)
  const planningUsage = { llmCalls: 0, imageCalls: 0, layerCalls: 0 }
  const campaignResults = []
  let status = "failed"
  let failure

  save("briefs.json", briefs.map(briefData))
  save("planning.json", planning)
  save("configuration.json", {
    provider: config.provider,
    model: config.model,
    approvedCallLimits: {
      helium: config.llmLimit,
      image: config.imageLimit,
      layers: config.layerLimit,
      retries: 0,
    },
  })

  try {
    let plan
    if (manual) {
      const errors = validateArtDirections(manualPlan, briefs)
      ensure(
        errors.length === 0,
        "수동 기획 검증 실패: " + errors.join(" "),
      )
      plan = manualPlan
      save("plan.json", plan)
      save("reviewed-plan.json", plan)
      save("review.json", {
        method: "developer-authored manual art direction plus automated schema and supported-claim validation",
        status: "passed",
        humanImageReview: false,
        manualCorrections: true,
        imageCallsAllowedAfterPlanValidation: briefs.length,
      })
    } else {
      const result = await planPhase5(config, {
        send,
        usage: planningUsage,
        briefs,
        onRaw: raw => save("helium-response.json", {raw, method:"automatic"}),
        onPlan: ({ plan: candidate, errors, strategy }) => {
          save("plan.json", candidate)
          save("review.json", {
            method: "automated schema and supported-claim validation",
            status: errors.length ? "failed" : "passed",
            errors,
            strategy,
            humanImageReview: false,
            manualCorrections: false,
            imageCallsAllowedAfterPlanValidation: errors.length
              ? 0
              : briefs.length,
          })
          if (!errors.length) save("reviewed-plan.json", candidate)
        },
      })
      plan = result.plan
    }

    const io = createTransport(config, send)
    for (const brief of briefs) {
      const direction = plan.directions.find(
        ({ id }) => id === brief.id,
      )
      const campaign = createImageCampaign(brief, direction, briefs)
      const prompt = imageBrief("B", "editorial", {}, campaign)
      const campaignFolder = join(folder, brief.id)
      mkdirSync(campaignFolder)
      const saveCampaign = (name, value) =>
        writeFileSync(
          join(campaignFolder, name),
          Buffer.isBuffer(value) ? value : JSON.stringify(value, null, 2),
        )
      const usage = { llmCalls: 0, imageCalls: 0, layerCalls: 0 }
      const start = Date.now()
      saveCampaign("campaign.json", briefData(brief))
      saveCampaign("art-direction.json", direction)
      saveCampaign("image-prompt.txt", prompt)

      try {
        const original = png(
          await io.image(prompt, null, usage, { fullCanvas: true }),
        )
        const poster = await sharp(original)
          .resize(1500, 2100, { fit: "cover", position: "centre" })
          .png()
          .toBuffer()
        saveCampaign("original.png", original)
        saveCampaign("poster.png", poster)
        usage.status = "success"
        campaignResults.push({ id: brief.id, status: "success" })
      } catch (error) {
        usage.status = "failed"
        usage.error = error instanceof Error ? error.message : "이미지 생성 실패"
        campaignResults.push({ id: brief.id, status: "failed" })
        throw error
      } finally {
        saveCampaign("usage.json", {
          ...usage,
          elapsedMs: Date.now() - start,
          costUSD: Number.isFinite(usage.falCostUSD)
            ? usage.falCostUSD
            : null,
          costStatus: Number.isFinite(usage.falCostUSD)
            ? "provider-reported"
            : usage.imageCalls
              ? "unconfirmed"
              : "no-call",
        })
      }
    }
    status = "success"
    return folder
  } catch (error) {
    failure = error instanceof Error ? error.message : "Phase 6 실행 실패"
    throw error
  } finally {
    const imageUsages = campaignResults.map(({ id }) => {
      const usagePath = join(folder, id, "usage.json")
      if (!existsSync(usagePath)) return null
      return JSON.parse(
        readFileSync(usagePath, "utf8"),
      )
    }).filter(Boolean)
    const allUsages = [planningUsage, ...imageUsages]
    const calls = allUsages.reduce(
      (sum, usage) =>
        sum +
        (usage.llmCalls || 0) +
        (usage.imageCalls || 0) +
        (usage.layerCalls || 0),
      0,
    )
    const costs = allUsages.flatMap((usage) => [
      ...(usage.llmCalls ? [usage.falLlmCostUSD] : []),
      ...(usage.imageCalls ? [usage.falCostUSD ?? usage.costUSD] : []),
      ...(usage.layerCalls ? [usage.layerCostUSD] : []),
    ])
    const costsKnown = costs.every(
      (cost) => Number.isFinite(cost) && cost >= 0,
    )
    save("usage.json", {
      status,
      provider: config.provider,
      model: config.model,
      llmCalls: planningUsage.llmCalls,
      imageCalls: imageUsages.reduce(
        (sum, usage) => sum + (usage.imageCalls || 0),
        0,
      ),
      layerCalls: 0,
      automaticRetries: 0,
      actualFalUSD: calls
        ? costsKnown
          ? costs.reduce((sum, cost) => sum + cost, 0)
          : null
        : null,
      costStatus: calls
        ? costsKnown
          ? "provider-reported"
          : "unconfirmed"
        : "no-call",
    })
    save("run-status.json", {
      status,
      completed: campaignResults,
      failure: failure || null,
    })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    ensure(
      process.argv.length === 3 &&
        ["--approved-phase6", "--approved-phase6-manual"].includes(
          process.argv[2],
        ) &&
        process.env.NODE_ENV === "development",
      "명시적 승인 후 개발 모드에서 --approved-phase6 옵션으로 실행하세요.",
    )
    const config = loadSettings()
    ensure(config.mode === "live", "live 설정 필요")
    const manualPlan =
      process.argv[2] === "--approved-phase6-manual"
        ? buildPhase6ManualPlan()
        : undefined
    console.log(await runPhase6Batch(config, { manualPlan }))
  } catch (error) {
    console.error(
      error instanceof StudioError ? error.message : "Phase 6 실험 실패",
    )
    process.exitCode = 1
  }
}
