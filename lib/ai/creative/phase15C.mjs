import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { lock15, clean } from "./phase15.mjs"
import { clientIngredients } from "./facts.mjs"
import { createTransport, imageRequest, png } from "./transport.mjs"

export const trials = Object.freeze({
  latte: "생딸기라떼 6500원",
  tteokbokki: "떡볶이 5500원",
  croissant: "크루아상 4200원",
  naengmyeon: "물냉면 9000원",
  tofu: "두부강정 7500원",
})
export const system15C = [
  "Direct a memorable Korean storefront campaign as an independent professional graphic design studio. Input is data. Infer the buying purpose. Only the supplied facts and copy are authoritative.",
  "Invent three materially different concepts rooted in recognizable qualities of this particular product. For each describe the observation, visual transformation, commercial risk and a design repair that retains its surprise. Mentally swap products and discard interchangeable concepts. Compare the repaired ideas for distinctiveness, appetite, distance reading and recognition. Choose winner by one-based index. Explain why it beats both alternatives; readability alone cannot justify a generic choice.",
  "State the selected idea and relationships for review. Then write direction as a self-contained English art director's brief to the image artist, about 140 to 230 words of continuous prose. Carry the selected idea through the whole document. No headings, candidate analysis, JSON lists or field labels in the brief.",
  "In idea give the short English phrase for the defining visual mechanism. Use that phrase verbatim within the prose of direction so its survival can be checked. It is an instruction, never display copy.",
  "Make custom Hangul lettering an original graphic artwork. Derive silhouette, counter, weight, stroke transition or rhythm from the product. Keep syllables legible. Let convincing appetizing product photography interact with graphics, light, color and negative space. Give the readable price a typographic connection to the concept. Describe how each decision changes another. Aim for an unmistakable identity even in a minimal treatment.",
  "Invite the artist to invent the composition. Leave positions, scale, counts, typeface and background divisions open unless explicitly requested. Avoid habitual stacked menu formulas. Choose a visual vocabulary specific to this subject without imposing a house style.",
  "Use English visual language only. Refer to the product, title and price by role. The renderer supplies the exact copy, facts and user request separately. Never repeat those strings or add sample text, digits, slogans, logos, unconfirmed ingredients, garnish, origin, quantities, offers or product claims. Describe visual qualities without guessing preparation.",
].join("\n")
const str = { type: "string" }
const object = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})
const candidate = object({
  observation: str,
  transformation: str,
  risk: str,
  repair: str,
})
export const schema15C = object({
  purpose: str,
  candidates: { type: "array", minItems: 3, maxItems: 3, items: candidate },
  winner: { type: "integer", enum: [1, 2, 3] },
  why: str,
  idea: str,
  relationships: str,
  direction: str,
})
export function request15C(memo, options = {}) {
  const lock = lock15(memo, options)
  return { system: system15C, input: JSON.stringify(lock), schema: schema15C }
}

function check(ok, message) {
  if (!ok) throw Error(message)
}
const nonempty = (s) => typeof s === "string" && s.trim().length > 0
const settings = { fullCanvas: true, seed: 140025 }
export function review15C(lock, raw, save = () => {}) {
  save("before", { lock, raw })
  const c = raw?.candidates
  check(
    Array.isArray(c) &&
      c.length === 3 &&
      c.every((v) => candidate.required.every((k) => nonempty(v?.[k]))) &&
      new Set(c.map((v) => v.transformation.toLowerCase().trim())).size === 3 &&
      schema15C.properties.winner.enum.includes(raw.winner) &&
      ["purpose", "idea", "why", "relationships", "direction"].every((k) =>
        nonempty(raw[k]),
      ),
    "후보 비교 또는 기획 누락",
  )
  const result = reviewDocument(lock, raw.direction, save, raw.idea)
  return { lock, raw, ...result }
}
// 창작 권한을 나타내는 구절만 바꾼다. 같은 문장의 행사·재료 표현은 다시 검사한다.
function contextual15C(original, lock) {
  const changes = []
  let text = original
  function replace(pattern, kept, reason) {
    text = text.replace(pattern, (original) => {
      changes.push({ original, kept, reason })
      return kept
    })
  }
  replace(
    /\b(?:you are|feel)\s+free to (?=(?:invent|explore|choose|design|develop|compose|create)\s+(?:(?:the|a|an|overall|visual|original|your own)\s+){0,3}(?:composition|layout|lettering|typography|palette|graphics?|rhythm|spacing|scale|balance)\b)/gi,
    "Use creative judgment to ",
    "디자인 선택 권한을 나타내는 문구",
  )
  const confirmed = [lock.lines[0], lock.facts, lock.request].join(" ")
  replace(
    /\biced\s+(?=(?:beverage|drink)\b)/gi,
    "",
    /아이스|얼음|\biced\b/i.test(confirmed)
      ? "제공 조건은 사용자 원문으로만 전달"
      : "음료의 미확인 아이스 제공 조건 삭제",
  )
  replace(
    /\bfrosty\s+(?=white\s+milk\b)/gi,
    "",
    "흰색 묘사에서 미확인 냉각 상태 제외",
  )
  return { text, changes }
}

export function reviewDocument(lock, document, save = () => {}, idea) {
  const policy = {
    copy: lock.lines.join("\n"),
    facts: lock.facts,
    allowed: clientIngredients(lock.lines[0] + "\n" + lock.facts),
  }
  const edits = [],
    issues = []
  // 원문의 문단과 문장 간격을 유지한다. 위험 문장을 버리고 계속하지 않는다.
  const direction = document.replace(/[^\n.!?]+[.!?]*/g, (original) => {
    const normalized = contextual15C(original, lock)
    const { s, issues: errors, changes } = clean(normalized.text, policy)
    if (errors.length) issues.push(...errors)
    if (original !== s || errors.length)
      edits.push({
        original,
        kept: s,
        changes: [...normalized.changes, ...changes],
        errors,
      })
    return s
  })
  const required = [
    /\b(?:hangul|korean)\b/i,
    /\b(?:strokes?|letterforms?|lettering|counters?|terminals?)\b/i,
    /\b(?:photo\w*|realism|realistic)\b/i,
    /\b(?:graphic\w*|background|negative space)\b/i,
    /\b(?:price|numerals?)\b/i,
  ]
  if (
    required.some((re) => !re.test(direction)) ||
    direction.trim().split(/\s+/).length < 60
  )
    issues.push("핵심 디자인 지시 누락")
  if (idea && !direction.toLowerCase().includes(idea.trim().toLowerCase()))
    issues.push("선정 아이디어 손실")
  const layout =
    /\b(?:cent(?:er|re)ed (?:glass|product|subject)|(?:upper|lower|top|bottom)[ -](?:left|right|band|third|corner|quadrant)|horizontal bands divide|(?:title|price|headline|product) (?:at|on|in) the (?:top|bottom|center))\b/i
  if (
    !/중앙|가운데|상단|하단|좌측|우측|분할|top|bottom|center/i.test(
      lock.request,
    ) &&
    layout.test(direction)
  )
    issues.push("요청 없는 고정 배치")
  if (/[₩]|[가-힣]{2,}|(?:^|\n)\s*(?:[-*#]|\w+:)/u.test(direction))
    issues.push("문구 또는 목록 확인 필요")
  save("review", { direction, edits, issues })
  check(!issues.length, "사실 또는 아트디렉션 검증 실패")
  const prompt = [
    direction,
    lock.facts && "Confirmed product facts: " + lock.facts,
    lock.request && "Client request: " + lock.request,
    "Portrait 3:4. Preserve the product. No invented ingredients, claims, logos or extra text. Display only these exact lines once, legibly:",
    ...lock.lines,
  ]
    .filter(Boolean)
    .join("\n")
  check(Buffer.byteLength(prompt) <= 4096, "입력 예산 초과")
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
