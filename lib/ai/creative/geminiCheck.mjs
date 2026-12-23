// Manual only. Run with --import ./lib/ai/creative/loader.mjs.
import {
  falOpenRouterProfile,
  loadSettings,
  createTransport,
  StudioError,
  ensure,
} from "./transport.mjs"
import { references, planningInstruction } from "./live.mjs"
import { layeredSchema } from "./typography.mjs"
import { validShape } from "./livePlan.ts"
import sharp from "sharp"

const [test] = process.argv.slice(2)
if (process.argv.length !== 3 || !["A", "B", "C", "D"].includes(test)) {
  console.error("테스트 A, B, C, D 중 하나를 지정하세요.")
  process.exit(2)
}
const report = { test, success: false }
const usage = { llmCalls: 0 }
const start = Date.now()
try {
  const { provider, fal, model, llmLimit } = loadSettings()
  falOpenRouterProfile(model)
  const endpoint =
    "https://fal.run/openrouter/router/openai/v1/chat/completions"
  Object.assign(report, { provider, model, endpoint })
  ensure(fal, "FAL_KEY 설정을 확인하세요.")
  ensure(
    llmLimit >= 1,
    "실행 전에 CLICK_APPROVED_LLM_CALLS=1을 명시적으로 승인하세요.",
  )
  let sent = false
  async function once(url, options) {
    ensure(!sent && url === endpoint, "추가 요청 차단")
    sent = true
    const res = await fetch(url, options)
    report.http = res.status
    if (res.ok) {
      const data = await res.json()
      report.structure = ["choices", "usage"].filter((k) => data?.[k] != null)
      report.tokens = Object.fromEntries(
        Object.entries(data?.usage ?? data?.usageMetadata ?? {}).filter(
          ([k, v]) =>
            /^(prompt_tokens|completion_tokens|total_tokens)$/.test(k) &&
            Number.isSafeInteger(v),
        ),
      )
      report.providerCostUSD =
        Number.isFinite(data?.usage?.cost) && data.usage.cost >= 0
          ? data.usage.cost
          : null
      return Response.json(data)
    }
    return res
  }
  const io = createTransport({ provider, model, fal }, once)
  if (test === "C" || test === "D") {
    const schema =
      test === "D"
        ? layeredSchema
        : {
            type: "object",
            properties: { ok: { type: "boolean" } },
            required: ["ok"],
          }
    const text =
      test === "D"
        ? JSON.stringify({
            asOf: new Date().toISOString(),
            sources: { memo: "가상 카페 딸기라떼 6500원 출시 포스터" },
            files: [],
            references,
            visualMode: "full-canvas layered artwork",
          })
        : "Return ok set to true."
    const value = await io.plan(
      test === "D" ? planningInstruction(true) : "Respond with JSON.",
      [{ type: "text", text }],
      schema,
      usage,
    )
    report.validJSON = true
    report.validSchema =
      test === "C"
        ? value?.ok === true && Object.keys(value).length === 1
        : validShape(value, schema)
    ensure(report.validSchema, "스키마 검증 실패")
    if (test === "D") report.plan = value
  } else {
    let input = "Reply OK."
    if (test === "B") {
      const image = await sharp({
        create: {
          width: 1,
          height: 1,
          channels: 3,
          background: { r: 220, g: 40, b: 40 },
        },
      })
        .png()
        .toBuffer()
      input = [
        { type: "text", text: "Describe this synthetic red pixel." },
        { type: "image", mime_type: "image/png", data: image.toString("base64") },
      ]
    }
    const text = await io.generateText(
      "Reply with a short answer.",
      input,
      usage,
    )
    ensure(typeof text === "string" && text.trim(), "fal Helium 텍스트 결과 없음")
    report.validText = true
  }
  report.success = true
} catch (error) {
  report.error =
    error instanceof StudioError
      ? error.message
      : "진단 설정 또는 응답 구조 오류"
  process.exitCode = 1
}
if (usage.llmCalls) {
  report.llmCalls = usage.llmCalls
  report.tokens = {
    input: usage.input ?? null,
    output: usage.output ?? null,
    total: usage.total ?? null,
  }
  report.providerCostUSD =
    usage.falLlmCostUSD ?? report.providerCostUSD ?? null
  for (const key of [
    "providerErrorCode",
    "providerErrorType",
    "requestId",
    "failureStage",
  ]) {
    if (usage[key] !== undefined) report[key] = usage[key]
  }
}
report.elapsedMs = Date.now() - start
console.log(JSON.stringify(report, null, 2))
