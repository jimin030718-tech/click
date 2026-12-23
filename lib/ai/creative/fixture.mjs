// Offline TEST 01 fixture only. The existing CLICK symbol stands in for image bytes.
import { readFileSync } from "node:fs"
export const memo =
  "이번에 우리 카페에서 딸기라떼를 새로 출시했어. 가격은 6500원이고 생딸기를 사용해. 매장 입구에 붙일 홍보 포스터 만들어줘."
export const placeholder =
  "data:image/png;base64," +
  readFileSync(
    new URL("../../../public/assets/click-logo.png", import.meta.url),
  ).toString("base64")
export const sample = {
  action: "generate",
  memo,
  consent: true,
  rights: true,
  docs: [],
  files: [],
}
export const mockConfig = {
  mode: "mock",
  google: "offline",
  fal: "offline",
  llmLimit: 5,
  imageLimit: 2,
}
export function fixture() {
  const box = (id, role, text, y, h, size, quote = "", product = "") => ({
    id,
    role,
    text,
    x: 36,
    y,
    w: 528,
    h,
    size,
    source: "memo",
    quote,
    product,
  })
  return {
    question: "",
    business: "카페",
    goal: "신메뉴 출시",
    format: "입구용",
    concept: "상품 중심",
    exclusions: "",
    facts: [],
    reference: "hero",
    bg: "#fff7ee",
    ink: "#5b1924",
    font: "sans-serif",
    imagePrompt: "A strawberry latte in soft window light",
    sourcePhoto: "",
    change: "create",
    layers: [
      box("label", "badge", "NEW MENU", 38, 40, 20),
      box("main", "title", "딸기라떼", 82, 105, 68, "딸기라떼", "딸기라떼"),
      box("art", "photo", "", 192, 400, 0),
      box("tag", "copy", "생딸기로 즐기는 한 잔", 606, 65, 25, "생딸기"),
      box("price", "price", "6,500원", 690, 109, 52, "6500원", "딸기라떼"),
    ],
  }
}
export function googleAnswer(data) {
  return Response.json({
    status: "completed",
    steps: [
      {
        type: "model_output",
        content: [{ type: "text", text: JSON.stringify(data) }],
      },
    ],
    usage: {
      total_input_tokens: 1200,
      total_output_tokens: 630,
      total_thought_tokens: 12,
    },
  })
}
export async function offline(url, options) {
  if (url.startsWith("https://fal.run/"))
    return Response.json({ images: [{ url: placeholder }] })
  const { input } = JSON.parse(options.body)
  const { sources, previous, files } = JSON.parse(input[0].text)
  if (input.at(-2)?.text === "다음 PNG가 실제 검수 대상")
    return googleAnswer({
      balance: "모의 검수",
      readability: "미평가",
      product: "미평가",
      identity: "미평가",
      accuracy: "미평가",
      revision: "미평가",
    })
  if (sources.memo !== memo) return Response.json({}, { status: 422 })
  const data = previous || fixture()
  data.sourcePhoto = files.find((f) => f.role === "food")?.id || ""
  if (sources.edit) {
    data.change = "text"
    Object.assign(data.layers.at(-1), {
      text: "8,500원",
      quote: "8500원",
      source: "edit",
    })
  }
  return googleAnswer(data)
}
