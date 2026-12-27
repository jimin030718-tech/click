import { clean } from "./phase15.mjs"
import { clientIngredients, designClaims, servedHot } from "./facts.mjs"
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
function check(ok, message) {
  if (!ok) throw Error(message)
}
const nonempty = (s) => typeof s === "string" && s.trim().length > 0
export function reviewPlan(lock, raw, save = () => {}) {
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
  const result = reviewBrief(lock, raw.direction, save, raw.idea)
  return { lock, raw, ...result }
}
// 디자인 대상에 붙은 재질 비유만 치환한다. 제품 자체의 재료는 이 규칙으로 허용하지 않는다.
const typeMetaphor =
  /\bmilk-stained(?=\s+(?:Hangul|lettering|letterforms?|strokes?|typography)\b)/gi
// 재료의 실재를 뜻하지 않는 명시적 색상과 조명만 바꾼다.
const goldLight = /\b(?:honey|butter|caramel)[- ](?:gold(?:en)?|yellow|amber)(?=\s+(?:rim |side |graphic )?(?:light(?:ing)?|glow|shadows?|palette|ink|background|strokes?|lettering|highlights?)\b)/gi
const paleSurface = /\b(?:cream|milk)[- ](?:white|colou?red)(?=\s+(?:paper|canvas|light(?:ing)?|texture|glow|letterforms?|shadows?)\b)/gi
// 사용자가 적은 행사가·행사 조건을 가리키는 말만 중립어로 바꾼다.
// 앞말이 아래의 평범한 말일 때만 바꾼다. special, flash 같은 수식어나 SALE 표기는 그대로 두어 검사에 걸리게 한다.
const plain = "(?<=^\\s*|[,;:(]\\s*|\\b(?:the|a|an|this|that|these|those|its|their|both|all|every|each|any|and|or|but|with|of|to|for|from|in|into|on|onto|by|as|at|between|beside|near|under|below|above|over|around|behind|through|while|where|let|lets|letting|make|makes|making|keep|keeps|keeping|give|gives|giving|place|set|treat|draw|render|show|turn|connect|anchor|anchors|emphasize|highlight|separate|distinguish|supplied|provided|given|original|regular|actual|exact|lower|second|bold|bolder|larger|smaller|large|small|clear|legible|readable|crisp|prominent|dominant|main|key|compact|quiet|secondary|heavy|bright)\\s+)"
const phrase = (first, second) => new RegExp(plain + "\\b" + first + "[- ](" + second + ")\\b", "g")
const salePrice = phrase("[Ss]ale", "[Pp]rices?")
const offerDates = phrase("[Oo]ffer", "[Dd]ates?|[Pp]eriods?")
const offerConditions = phrase("[Oo]ffer", "[Cc]onditions?")
// 같은 문장에 없는 혜택을 꾸미는 말이 있으면 아무것도 바꾸지 않는다.
const hype = /\b(?:limited[- ]time|bogo|buy[- ]one|(?:two|three)[- ]for[- ]\w+|half[- ](?:off|price)|discounted|gifts?|last[- ]chance|special[- ]offers?)\b/i
const confirmedPhrases = (text, { salePrice: price, dates, conditions } = {}) => hype.test(text) ? [] : [
  price && [salePrice, "current $1"],
  dates && [offerDates, "supplied $1"],
  conditions && [offerConditions, "supplied $1"],
].filter(Boolean)

// free와 organic이 배치·선·글자·움직임을 꾸밀 때만 중립어로 바꾼다. 상품을 꾸미면 바꾸지 않아 검사에 걸린다.
const looks = "(?:(?:brush|brushed|undulating|flowing|horizontal|vertical|curved|graphic|abstract|soft|loose|continuous|fluid|rounded|hand-drawn|custom|hangul|calligraphic|asymmetric(?:al)?|rhythmic|sweeping|visual|natural|bold|expressive|ink),?\\s+(?:and\\s+)?){0,3}"
const curved = "bands?|ribbons?|shapes?|forms?|silhouettes?|contours?|edges|curves?|lines?|linework|strokes?|brushwork|brushstrokes?|letterforms?|lettering|typography|swirls?"
const moving = "compositions?|layouts?|arrangements?|rhythms?|movements?|motions?|flow|gestures?|asymmetry|balance|spacing|transitions?|energy"
const design = curved + "|" + moving
const verb = "(?:feels?|looks?|remains?|stays?|is|are|seems?|appears?|becomes?)"
const designWords = [
  [new RegExp("\\b(?:an\\s+)?organic,?\\s+(?=" + looks + "(?:" + curved + ")\\b)", "gi"), "naturally curved "],
  [new RegExp("\\b(?:an\\s+)?organic,?\\s+(?=" + looks + "(?:" + moving + ")\\b)", "gi"), "naturally flowing "],
  [new RegExp("(\\b(?:" + design + ")\\s+" + verb + "\\s+)organic\\b(?!\\s+\\w*(?:meat|beef|food))", "gi"), "$1fluid"],
  [new RegExp("\\bfree[- ](?=(?:flowing|floating|moving)\\s+" + looks + "(?:" + design + ")\\b)", "gi"), "loosely "],
  [new RegExp("\\bfree,?\\s+(?=" + looks + "(?:" + design + ")\\b)", "gi"), "loose "],
  [new RegExp("(\\b(?:" + design + ")\\s+" + verb + "\\s+)free\\b(?=\\s*(?:[.,;]|and\\b|to\\s+(?:move|drift|curve|stretch|bend|breathe|flow|swell|expand|overlap)\\b))", "gi"), "$1open"],
  [/\bbreak(s|ing)? free (?:of|from) (?=(?:(?:the|a|any|its|strict|rigid|conventional|static)\s+){0,2}(?:grids?|frames?|layouts?|baselines?|borders?|edges?|margins?|structures?|symmetry)\b)/gi, "mov$1 beyond "],
]
// 같은 문장에서 증정이나 구매를 말하면 배치가 아니라 혜택일 수 있으므로 바꾸지 않는다.
const benefit = /\b(?:purchase|orders?|gifts?|deliver\w*|toppings?|refills?|samples?|servings?|drinks?|coupons?|customers?|buy|deals?|offers?|certified|farm\w*|ingredients?)\b/i
const breakFree = { "": "move beyond ", s: "moves beyond ", ing: "moving beyond " }
function neutralDesign(text, changes = []) {
  if (benefit.test(text)) return text
  return designWords.reduce((value, [pattern, neutral]) => value.replace(pattern, (original, word) => {
    let kept = neutral.startsWith("mov$1") ? breakFree[(word ?? "").toLowerCase()]
      : neutral.replace("$1", typeof word === "string" ? word : "")
    if (/^an\s/i.test(original)) kept = original[0] + " " + kept
    else if (/^[A-Z]/.test(original)) kept = kept[0].toUpperCase() + kept.slice(1)
    changes.push({ original, kept, reason: "배치·선·글자·움직임을 꾸미는 말을 중립 표현으로 변환" })
    return kept
  }), text)
}
const visualIdea = (text, confirmed) => confirmedPhrases(text, confirmed)
  .reduce((value, [pattern, kept]) => value.replace(pattern, kept), neutralDesign(text)).replace(typeMetaphor, "ivory-stained")
  .replace(goldLight, "warm gold").replace(paleSurface, "ivory")

// 창작 권한을 나타내는 구절만 바꾼다. 같은 문장의 행사·재료 표현은 다시 검사한다.
function contextual15C(original, lock) {
  const changes = []
  let text = original
  function replace(pattern, neutral, reason) {
    text = text.replace(pattern, (original, word) => {
      const kept = neutral.replace("$1", word)
      changes.push({ original, kept, reason })
      return kept
    })
  }
  replace(
    /\b(?:(?:you are|feel)\s+)?free to (?=(?:invent|explore|choose|design|develop|compose|create)\s+(?:(?:the|a|an|overall|visual|original|your own)\s+){0,3}(?:composition|layout|lettering|typography|palette|graphics?|rhythm|spacing|scale|balance)\b)/gi,
    "Use creative judgment to ",
    "디자인 선택 권한을 나타내는 문구",
  )
  if (
    /\b(?:background|backdrop|graphic|palette)\b/i.test(original) &&
    !/\b(?:add|include|pour|mix|serve|with|contain\w*|top\w*|garnish\w*)\b/i.test(
      original,
    )
  ) {
    replace(
      /\bcream-white milk\b/gi,
      "ivory",
      "배경에서 재료를 지칭하지 않고 색상만 유지",
    )
  }
  text = neutralDesign(text, changes)
  for (const [pattern, kept] of confirmedPhrases(original, lock.confirmed))
    replace(pattern, kept, "사용자가 적은 행사 정보를 가리키는 말을 중립 표현으로 변환")
  replace(typeMetaphor, "ivory-stained", "글자의 얼룩 효과를 색으로 표현")
  replace(goldLight, "warm gold", "조명과 그래픽의 황금색 비유를 중립 색상으로 변환")
  replace(paleSurface, "ivory", "빛과 표면의 흰색 계열 표현을 중립화")
  replace(
    /\b(?:freshly[- ](?:baked|made|picked)|house[- ]made|homemade)\s+(?=(?:product|subject|item)\b)/gi,
    "",
    "제조 시점과 방식을 추정하는 수식어만 제외하고 사용자 사실을 우선",
  )
  replace(
    /\bcream-white(?=\s+(?:background|backdrop|ink|palette)\b)/gi,
    "ivory",
    "흰색 계열의 색상명만 중립화",
  )
  replace(
    /\bbreaks? free of (?=(?:stacked |conventional |generic |rigid )*(?:menu |poster )?(?:formulas?|layouts?|grids?|templates?)\b)/gi,
    "avoids ",
    "무료 행사가 아닌 구도 지시",
  )
  replace(
    /\bwithout adding (?:any )?(?:extra )?(?:(?:slogans?|ingredients?|garnishes|captions?|logos?)(?:,\s*|\s+or\s+|\s+and\s+))+(?:(?:or|and)\s+)?(?:decorative clutter|slogans?|ingredients?|garnishes|captions?|logos?)(?=[.!;,]|$)/gi,
    "without introducing any additions",
    "추가 금지 목록은 최종 공통 금지 지시와 통합",
  )
  replace(
    /\bcondensation-beaded(?=\s+(?:cup|glass|bottle)\b)/gi,
    "reflective",
    "냉각 조건 대신 표면 반사로 표현",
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

export function reviewBrief(lock, document, save = () => {}, idea) {
  const hot = servedHot(lock.lines, lock.request)
  const policy = {
    copy: lock.lines.join("\n"),
    facts: lock.facts,
    allowed: [...clientIngredients(lock.lines.join(" ") + "\n" + lock.facts), ...(hot ? ["steam"] : [])],
    hot,
  }
  const edits = [],
    issues = [],
    flags = [],
    dropped = []
  // 원문의 문단과 문장 간격을 유지한다. 위험한 문장은 통째로 빼고, 남은 글만으로 아래 필수 검사를 다시 한다.
  const direction = document.replace(/[^\n.!?]+[.!?]*/g, (original) => {
    const normalized = contextual15C(original, lock)
    const { s: cleaned, issues: found, changes, flags: words = [] } = clean(normalized.text, policy)
    const errors = lock.claims?.test(original) ? [...found, "미확인 상품 사실"] : found
    const s = errors.length ? "" : cleaned
    flags.push(...words)
    dropped.push(...errors)
    if (original !== s || errors.length)
      edits.push({
        original,
        kept: s,
        changes: [...normalized.changes, ...changes],
        errors,
      })
    return s
  })
  // 문장을 이어 붙인 최종본도 한 번 더 본다. 남은 위험 표현이 있으면 보내지 않는다.
  issues.push(...designClaims(direction, policy))
  if (lock.claims?.test(direction)) issues.push("미확인 상품 사실")
  const required = [
    /\b(?:hangul|korean)\b/i,
    /\b(?:strokes?|letterforms?|lettering|counters?|terminals?)\b/i,
    /\b(?:photo\w*|realism|realistic)\b/i,
    /\b(?:graphic\w*|background|negative space)\b/i,
    ...(lock.noPrice ? [] : [/\b(?:price|numerals?)\b/i]),
  ]
  if (
    required.some((re) => !re.test(direction)) ||
    direction.trim().split(/\s+/).length < 60
  )
    issues.push("핵심 디자인 지시 누락")
  if (
    idea &&
    (!document.toLowerCase().includes(idea.trim().toLowerCase()) ||
      !direction.toLowerCase().includes(visualIdea(idea, lock.confirmed).trim().toLowerCase()))
  )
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
  save("review", { direction, edits, issues, flags, dropped })
  check(!issues.length, "사실 또는 아트디렉션 검증 실패")
  const build = (lettering) => [
    direction,
    lettering,
    lock.assets,
    lock.facts && "Confirmed product facts: " + lock.facts,
    lock.request && "Client request: " + lock.request,
    "Portrait 3:4. Preserve the product. No invented ingredients, claims, unprovided logos or extra text. Display only these exact lines once, legibly:",
    ...lock.lines,
  ]
    .filter(Boolean)
    .join("\n")
  // 글자 지시 때문에 한도를 넘으면 그 지시만 빼서, 이미 비용을 낸 기획을 버리지 않는다.
  const full = build(lock.lettering)
  const prompt = Buffer.byteLength(full) <= 4096 ? full : build()
  check(Buffer.byteLength(prompt) <= 4096, "입력 예산 초과")
  return { direction, prompt }
}
