// Phase 11B 이전 코드의 사본(0a6e6e6). 11C의 '개선 전' 비교용이므로 고치지 않습니다. 비교가 끝나면 폴더째 지웁니다.
const rules = [
  {
    category: "season",
    terms:
      /\b(?:spring|summer|autumn|fall|winter|seasonal)\b|봄|여름|가을|겨울|제철|계절|시즌/giu,
    evidence:
      /\b(?:spring|summer|autumn|fall|winter|seasonal)\b|봄|여름|가을|겨울|제철|계절|시즌/iu,
  },
  {
    category: "ingredients",
    terms:
      /\b(?:milk|cream|foam|topping|compote|pulp|garnish|condensation|syrup|berries|slices|ice cubes?)\b|우유|생딸기|생크림|폼|거품|토핑|콩포트|과육|결로|시럽|베리|슬라이스|얼음/giu,
    evidence:
      /\b(?:milk|cream|foam|topping|compote|pulp|garnish|condensation|syrup|berries|slices|ice cubes?)\b|우유|생딸기|생크림|폼|거품|토핑|콩포트|과육|결로|시럽|베리|슬라이스|얼음/iu,
  },
  {
    category: "taste",
    terms:
      /\b(?:sweet(?:ness)?|sour|tangy|juicy|delicious|flavorful)\b|달콤|새콤|상큼|고소|맛있|풍미|진한 맛/giu,
    evidence:
      /\b(?:sweet(?:ness)?|sour|tangy|juicy|delicious|flavorful)\b|달콤|새콤|상큼|고소|맛있|풍미|진한 맛/iu,
  },
  {
    category: "temperature",
    terms:
      /\b(?:iced|ice[- ]cold|cold|chilled|hot)\b|아이스|차가운|뜨거운|따뜻한/giu,
    evidence:
      /\b(?:iced|ice[- ]cold|cold|chilled|hot)\b|아이스|차가운|뜨거운|따뜻한/iu,
  },
  {
    category: "promotion",
    terms:
      /\b(?:discount|sale|free|limited time|best seller|number one)\b|\d+\s*%|할인|특가|무료|한정|베스트셀러|1위|최초/giu,
    evidence:
      /\b(?:discount|sale|free|limited time|best seller|number one)\b|\d+\s*%|할인|특가|무료|한정|베스트셀러|1위|최초/iu,
  },
  {
    category: "origin-or-quality",
    terms:
      /\b(?:organic|locally sourced|domestic|handmade|sugar[- ]free|low[- ]calorie|signature|award[- ]winning)\b|국내산|유기농|무첨가|무농약|수제|저칼로리|무설탕|시그니처|수상/giu,
    evidence:
      /\b(?:organic|locally sourced|domestic|handmade|sugar[- ]free|low[- ]calorie|signature|award[- ]winning)\b|국내산|유기농|무첨가|무농약|수제|저칼로리|무설탕|시그니처|수상/iu,
  },
]

function isNegated(text, index, length) {
  const prefix = text.slice(Math.max(0, index - 48), index)
  const suffix = text.slice(index + length, index + length + 24)
  return (
    /(?:no|not|without|avoid|never|don't|do not|free of)\s+(?:[\w-]+\s*){0,3}$/i.test(
      prefix,
    ) ||
    /(?:추가하지|넣지|사용하지|배제|제외|없는|없이|금지)[\s\w-]{0,16}$/u.test(
      prefix,
    ) ||
    /^(?:[- ]free|[- ]less| 대신| 없이|를 사용하지|을 사용하지|가 아닌|가 아니라)/iu.test(
      suffix,
    )
  )
}

function isColorUse(text, match) {
  const suffix=text.slice(match.index+match[0].length)
  if (/^fall$/i.test(match[0]) &&
      /\b(?:shadows?|rays|highlights?|lines|strokes)\s+$/i.test(text.slice(0,match.index)) &&
      /^\s+(?:to|towards?|across|on|over|behind|away|off|into|from)\b/i.test(suffix)) return true
  if (/^(?:signature|seasonal|cold|hot|summer|winter|spring|autumn|fall|sweet|시그니처|계절|따뜻한|차가운)$/iu.test(match[0]) &&
    /^\s+(?:(?:graphic|color|visual)\s+)?(?:palette|motif|typography|lighting|lettering|brushwork|typeface|hue|조명|서체|색감|팔레트)(?:\b|\s|$|[.,])/iu.test(suffix)) return true
  if (match[0].toLowerCase()==="organic" && /^\s+(?:brush[- ]like edges|lettering|curves|shapes|typography|linework|forms|composition)\b/i.test(suffix))return true
  if (match[0].toLowerCase() !== "cream") return false
  const before = text.slice(Math.max(0, match.index - 36), match.index)
  const after = text.slice(match.index + match[0].length, match.index + match[0].length + 36)
  const context = before + after
  const color =
    /^\s+\(?#(?:[a-f\d]{6}|[a-f\d]{3})\b\)?/i.test(after) ||
    /\b(?:pale|muted|light|warm|cool|quiet) $/i.test(before) &&
      /^(?:[.,;]|\s+(?:pocket|space|contrast|guarantees|balances|plane|canvas)\b)/i.test(after) ||
    /(?:ink|gold|black|red|green|navy),? and muted $/i.test(before) && /^,/.test(after) ||
    /^\s*\(#[a-f\d]{6}\)\s*(?:surfaces?|tones?|background|palette|paper|accents?)\b/i.test(after) ||
    /(?:palette|background|color|paper)[: ]+$/i.test(before) ||
    /^\s*(?:[- ]colou?red|colou?r|background|backdrop|palette|tone|shade|field|surfaces?|paper)\b/i.test(after)
  const food = /\b(?:filling|layer|topping|foam|sauce|icing|drizzle|whipped|fresh)\b/i.test(
    context,
  )
  return color && !food
}

export function unsupportedClaims(text, sources) {
  const sourceText = [...sources.values()].join("\n")
  const found = new Set()
  for (const rule of rules) {
    const grounded = [...sourceText.matchAll(
      new RegExp(rule.evidence.source, "giu"),
    )].some((match) => !isNegated(sourceText, match.index, match[0].length))
    for (const match of text.matchAll(rule.terms)) {
      if (
        !isNegated(text, match.index, match[0].length) &&
        !isColorUse(text, match) &&
        !grounded
      )
        found.add(rule.category + ":" + match[0])
    }
  }
  return [...found]
}

export function repairVisual(text, sources) {
  const removed = []
  const clean = text.split(/(?<=[.!?;])\s+/u).filter(sentence => {
    const reasons = unsupportedClaims(sentence, sources)
    if (!reasons.length) return true
    removed.push({ sentence, reasons })
    return false
  }).join(" ").trim()
  return { clean, removed }
}
