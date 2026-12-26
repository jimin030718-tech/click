import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { lock15 } from "./phase15.mjs"
import { reviewBrief, reviewPlan, schema15C, system15C } from "./direction15Core.mjs"
export { schema15C, system15C }
import { createTransport, imageRequest, png } from "./transport.mjs"

export const trials = Object.freeze({
  latte: "생딸기라떼 6500원",
  tteokbokki: "떡볶이 5500원",
  croissant: "크루아상 4200원",
  naengmyeon: "물냉면 9000원",
  tofu: "두부강정 7500원",
})
export function request15C(memo, options = {}) {
  const lock = lock15(memo, options)
  return { system: system15C, input: JSON.stringify(lock), schema: schema15C }
}

function check(ok, message) {
  if (!ok) throw Error(message)
}
const settings = { fullCanvas: true, seed: 140025 }

export function review15C(lock, raw, save = () => {}) {
  return { lock, raw, ...payloadFor(reviewPlan(lock, raw, save), save) }
}
export function reviewDocument(lock, document, save = () => {}, idea) {
  return payloadFor(reviewBrief(lock, document, save, idea), save)
}
function payloadFor({direction, prompt}, save) {
  const { model, body } = imageRequest(prompt, null, settings)
  check(
    model === "google/nano-banana-3" &&
      body.prompt === prompt &&
      !body.image_urls &&
      body.num_images === 1 &&
      body.resolution === "2K" &&
      body.aspect_ratio === "3:4" &&
      body.thinking_level === "high",
    "전송 조건 오류",
  )
  const payload = { model, ...body, seed: settings.seed }
  save("prompt", payload)
  return { direction, payload }
}

// 실험 단위로 예약하고 실패 기록도 남긴다. CLI와 인증 정보 자동 로딩은 제공하지 않는다.
export async function run15C(
  id,
  { root, fal, send, limitUSD, approved = false },
) {
  check(
    approved === true && Object.hasOwn(trials, id) && limitUSD === 0.7 && fal,
    "승인 범위 또는 예산 확인",
  )
  const request = request15C(trials[id])
  mkdirSync(root, { recursive: true })
  const folder = join(root, id)
  mkdirSync(folder)
  const save = (name, value) =>
    writeFileSync(
      join(folder, name + (Buffer.isBuffer(value) ? ".png" : ".json")),
      Buffer.isBuffer(value) ? value : JSON.stringify(value, null, 2),
      { flag: "wx" },
    )
  const io = createTransport(
    {
      fal,
      provider: "fal-openrouter",
      model: "google/gemini-helium",
      keepRequests: false,
    },
    send,
  )
  const usage = { llmCalls: 0, imageCalls: 0, layerCalls: 0, limitUSD }
  try {
    save("request", request)
    const raw = await io.plan(
      request.system,
      request.input,
      request.schema,
      usage,
      (text) => save("helium", { text }),
    )
    const result = review15C(JSON.parse(request.input), raw, save)
    check(
      usage.llmCalls === 1 &&
        Number.isFinite(usage.falLlmCostUSD) &&
        usage.falLlmCostUSD <= 0.04,
      "기획 비용 누락 또는 한도 초과",
    )
    const image = await io.image(result.payload.prompt, null, usage, settings)
    save("result", png(image))
    check(
      Number.isFinite(usage.falCostUSD) && usage.falCostUSD <= 0.66,
      "이미지 실제 정산 확인 필요",
    )
    usage.totalUSD = usage.falLlmCostUSD + usage.falCostUSD
    return result
  } finally {
    save("usage", usage)
  }
}
