// 기획 글(영어 디자인 지시)을 버리지 않고 안전하게 고치는 규칙. 외부 호출은 없다.
//  1) 사용자가 직접 적은 말은 확정 사실로 인정한다.
//  2) 꾸밈말은 그 말만 중립 표현으로 바꾼다.
//  3) 그래도 모자라면 미리 써 둔 안전한 디자인 문단으로 채운다.

// ---- 사용자가 적은 말 ----
// "할인 없이", "신메뉴는 아니에요"처럼 부정한 말은 적지 않은 것으로 본다.
const denied = /^[^.!?,\n]{0,10}?(?:없|빼|말고|아니|아닌|아님|제외|금지|넣지|쓰지|않|안\s?(?:해|합|하|돼|됩|줘|드)|마세요|못)/
export const says = (text, words) =>
  [...text.matchAll(new RegExp(words, "g"))].some((m) => !denied.test(text.slice(m.index + m[0].length)))

const seasons = [["겨울", "winter"], ["여름", "summer"], ["(?<![가-힣])새?봄(?!동)", "spring"], ["가을", "autumn|fall"]]
// 무료로 준다고 적은 대상. 이 대상에 붙은 free만 인정한다.
const gifts = [
  ["음료수?", "drinks?|beverages?|sodas?"], ["콜라|사이다", "colas?|cokes?|sodas?|drinks?"],
  ["커피|아메리카노", "coffees?|americanos?|drinks?"], ["배달", "delivery"], ["토핑", "toppings?"], ["리필", "refills?"],
  ["쿠키", "cookies?"], ["디저트", "desserts?"], ["사이즈\\s*업", "upgrades?|size[- ]ups?"], ["샷", "shots?"],
  ["감자\\s?튀김", "fries"], ["사은품|선물", "gifts?"], ["시식|샘플", "samples?|tastings?"], ["주차", "parking"],
  ["공기밥", "rice"], ["상담", "consultations?"], ["트리트먼트|케어", "treatments?|care"],
]
const given = "(?:무료|증정|제공|공짜|서비스|드려요|드립니다)"
// 대상과 혜택 사이에는 수량과 조사만 올 수 있다. "커피 2000원, 배달 무료"를 무료 커피로 읽지 않는다.
const amountOf = "\\s*(?:(?:\\d+|한|두|세)\\s*(?:캔|잔|개|병|조각|컵|장|회|접시|인분|봉지|세트))?\\s*(?:을|를|은|는|이|가|도)?\\s*"

export function confirmedWords(text) {
  const words = []
  let season = says(text, "계절|시즌|제철")
  for (const [ko, en] of seasons) if (says(text, ko)) { words.push(en); season = true }
  if (season) words.push("seasonal")
  if (says(text, "신메뉴|신상|신제품|새\\s?메뉴")) words.push("new (?:menu|arrival|item)s?")
  // 수제비는 손으로 만들었다는 뜻이 아니라 메뉴 이름이다.
  if (says(text, "수제(?!비)")) words.push("handmade", "homemade", "house[- ]made")
  if (says(text, "유기농")) words.push("organic")
  if (says(text, "시그니처")) words.push("signature")
  for (const [ko, en] of gifts)
    if (says(text, `(?:${ko})${amountOf}${given}|(?:무료|공짜)\\s*(?:로\\s*)?(?:${ko})`))
      words.push(`(?:free|complimentary)\\s+(?:${en})`)
  return {
    pattern: words.length ? new RegExp("\\b(?:" + words.join("|") + ")\\b", "gi") : null,
    sale: says(text, "할인|세일|특가") ||
      /(?:정상가|정가)\s*[:：]?\s*[\d,]+\s*원/.test(text) && /(?:할인가|행사가|판매가)\s*[:：]?\s*[\d,]+\s*원/.test(text),
  }
}

// ---- 단어만 고치기 ----
const neutral = {
  taste: [[/^sweetness$/, "warmth"], [/./, "inviting"]],
  temperature: [[/^hot$/, "vivid"], [/./, "cool"]],
  season: [[/^winter$/, "crisp"], [/^summer$/, "bright"], [/^spring$/, "light"], [/^autumn$/, "warm"], [/^fall$/, "settle"], [/./, "timely"]],
  ingredients: [[/^steam$/, "soft light"], [/^steam(?:ing|y)$/, "softly lit"], [/^milky$/, "soft ivory"]],
  promotion: [
    [/^new /, "featured item"], [/^(?:best[- ]sell|number one)/, "featured"], [/^freshly /, "inviting"],
    [/^(?:homemade|house[- ]made)$/, "expressive"], [/^premium /, "refined"], [/^(?:all[- ]natural|farm[- ]fresh)$/, "vivid"],
  ],
  "origin-or-quality": [[/^organic$/, "vivid"], [/^(?:signature|award[- ]winning)$/, "distinctive"], [/^handmade$/, "expressive"]],
}
// 검사 목록에는 없지만 사실처럼 들릴 수 있는 꾸밈말
const extras = [
  ["taste", /\b(?:tasty|yummy|savou?ry|tasting)\b/gi, "inviting"],
  ["origin-or-quality", /\bpremium\b/gi, "refined"],
  ["origin-or-quality", /\b(?:finest)\b/gi, "refined"],
  ["origin-or-quality", /\bfresh\b/gi, "vivid"],
  ["ingredients", /\bcreamy\b/gi, "smooth"],
]
const leftovers = [
  [/\bmilky\b/gi, "soft ivory"], [/\b(?:delicious|juicy|tangy|flavorful)\b/gi, "inviting"], [/\bsignature\b/gi, "distinctive"],
  [/\b(?:hand|home)made\b/gi, "expressive"], [/\baward[- ]winning\b/gi, "distinctive"], [/\borganic\b/gi, "fluid"], [/\biced\b/gi, "cool"],
  [/\bseasonal\b/gi, "timely"], [/\bwinter\b/gi, "crisp"], [/\bsummer\b/gi, "bright"], [/\bautumn\b/gi, "warm"],
  [/\blimited[- ]time\b/gi, "brief", true], [/\bbest[- ]seller\b/gi, "favorite", true], [/(?<!-)\bfree\b(?!-|\s+(?:of|from)\b)/gi, "open", true],
]
const seen = "(?:light|shadows?|colou?rs?|energy|warmth|air|space|texture|movement|rhythm|contrast|glow|ink|highlights?|grain|tension|tone|depth|pattern)"
const upTo3 = "(?:[\\w-]+\\s+){0,3}"
// 디자인을 말하는데 사실 검사에 걸리는 말. 그림을 말할 때만 바꾼다.
const artTerms = [
  [new RegExp("\\b(?:filled|infused|topped|garnished|made)\\s+(?:with|from|by)\\s+(?=" + upTo3 + seen + "\\b)", "gi"), "shaped by "],
  [new RegExp("\\bcontain(s?)\\b(?=\\s+" + upTo3 + seen + "\\b)", "gi"), "hold$1"],
  [new RegExp("\\boffer(?=\\s+" + upTo3 + "(?:" + seen + "|clarity|balance|legibility|focus|relief|room|support|recognition|impact)\\b)", "gi"), "provide"],
  [/\b(?:screen|block|risograph|woodblock|letterpress|linocut|silk-?screen|offset|art)[- ]?prints?\b/gi, "ink texture"],
  [/\bprint(?=\s+(?:texture|grain|quality|finish|medium|aesthetic|style)\b)/gi, "ink"],
  [/\bpromotions?\b/gi, "campaign"],
  [/\b\d{1,3}\s*(?:%|percent)\s+of\s+(?=the\s+(?:canvas|frame|poster|page|composition|image|area)\b)/gi, "much of "],
  [/\b(?:CMYK|RGB|HEX|LED)\s+/g, ""],
]
const giveaway = /\b(?:purchase|orders?|gifts?|deliver\w*|toppings?|refills?|samples?|servings?|drinks?|beverages?|coffees?|lattes?|cookies?|desserts?|upgrades?|parking|trials?|consult\w*|treatments?|haircuts?|coupons?|customers?|buy|get|gets|give|gives|giving|receive|enjoy|claim|win|with every|for free|one free|deals?|offers?)\b/i
const hugeSale = /\b(?:big|huge|flash|mega|final|clearance|extra|special|today|grand|biggest|limited|bogo|buy)\b/i

const escape = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
/** found: 지금 검사에 걸리는 "분류:단어" 목록. 고친 글과 로그에 남길 이유를 돌려준다. */
export function fixWords(text, { find, words, food }) {
  const flags = []
  const put = (pattern, kept, flag) => {
    const swap = (part) => part.replace(pattern, (word) => {
      if (flag) flags.push(flag + ":" + word.toLowerCase())
      return /^[A-Z][a-z]/.test(word) ? kept[0].toUpperCase() + kept.slice(1) : kept
    })
    // 사용자가 적어 확정된 말("free delivery")은 건드리지 않는다.
    text = words.pattern
      ? text.split(new RegExp("(" + words.pattern.source + ")", "gi")).map((part, i) => i % 2 ? part : swap(part)).join("")
      : swap(text)
  }
  for (const [pattern, kept] of artTerms) text = text.replace(pattern, kept)
  if (words.sale && !hugeSale.test(text)) {
    text = text.replace(/\b(?:discounted|reduced|sale)\s+(prices?|numerals?|figures?|amounts?)\b/g, "current $1").replace(/\bdiscounted\b/g, "current").replace(/\b(?:sale|discount)\b/g, "price reduction")
  }
  // "in winter"처럼 계절을 말하는 토막은 통째로 뺀다.
  if (find(text).some((claim) => claim.startsWith("season:")))
    text = text.replace(/\s+(?:in|during|for|of)\s+(?:(?:the|this)\s+)?(winter|summer|spring|autumn|fall)(?:\s+(?:season|menu))?(?=\s*[.,;]|\s+(?:and|with)\b)/gi, (all, word) => {
      if (words.pattern && new RegExp(words.pattern.source, "i").test(word)) return all
      flags.push("season:" + word.toLowerCase())
      return ""
    })
  for (const claim of find(text)) {
    const [category, word] = claim.split(/:(.*)/s)
    const pattern = new RegExp("\\b" + escape(word) + "\\b", "g")
    if (claim.toLowerCase() === "promotion:free") {
      // 배치도 아니고 확정한 혜택도 아닌 free. 무언가 준다는 문장이면 고치지 않고 통째로 빼게 둔다.
      if (!giveaway.test(text)) put(pattern, "open", category)
      continue
    }
    const kept = neutral[category]?.find(([re]) => re.test(word.toLowerCase()))?.[1]
    if (kept && word !== word.toUpperCase()) put(pattern, kept, category)
  }
  for (const [category, pattern, kept] of extras) put(pattern, kept, category)
  // 색을 꾸미거나 부정문에 있어 검사에 걸리지 않은 꾸밈말도 남기지 않는다. 지어낸 행사는 문장째 빼야 하므로 그대로 둔다.
  const promoted = find(text).some((claim) => claim.startsWith("promotion:"))
  for (const [pattern, kept, offer] of leftovers) if (!offer || !promoted) put(pattern, kept)
  if (food === false) text = text.replace(/\bappeti[sz]ing\b/gi, "inviting").replace(/\bappetite\b/gi, "interest")
  return {
    text: text.replace(/\b([Aa])\s+(?=inviting|expressive|open\b|ink\b)/g, "$1n ")
      .replace(/\b([Aa])n\s+(?=vivid|cool|crisp|bright|light\b|warm|timely|soft|featured|refined|distinctive|smooth|campaign|current|price)/g, "$1 "),
    flags,
  }
}

// ---- 문장째 빼야 하는 말 ----
// 검사 목록에 없는 곁들임과 뿌리는 재료. 빛이나 색을 뿌린다는 비유는 괜찮다.
const nations = "(?:italian|french|spanish|australian|american|japanese|norwegian|chilean|belgian|swiss|himalayan|hokkaido|jeju)"
const goods = "(?:servings?|portions?|cups?|cans?|bottles?|bowls?|plates?|pieces?|slices?|scoops?|toppings?|glasses|drinks?|beverages?|coffees?|lattes?|burgers?|cookies?|patties|cakes?|loaves|items?|sets?|customers?|days?|weeks?)"
const claimed = [
  // 할인과 증정
  /\b(?:discounted|reduced prices?|price cuts?|markdowns?|savings|save (?:money|big|more|up)|bargains?|cheap(?:er|est)?|complimentary|on the house|freebies?|gifts?|two[- ]for[- ]one|bogo|\w+ off (?:the|your|every) (?:order|purchase|menu|price))\b/i,
  // 원산지와 수량
  new RegExp("\\b" + nations + "\\s+(?:\\w+\\s+)?(?:beef|pork|salmon|butter|cheese|milk|salt|tomato(?:es)?|flour|chocolate|beans?|ingredients?|strawberr(?:y|ies)|tangerines?|wheat)\\b", "i"),
  new RegExp("\\b(?:two|three|four|five|six|seven|eight|nine|ten|dozen|double|triple|extra)\\s+(?:[a-z-]+\\s+)?" + goods + "\\b", "i"),
]
const added = new RegExp(
  "\\b(?:drizzl\\w*|sprinkl\\w*|garnish\\w*|scatter\\w*)\\b(?!\\s+" + upTo3 + seen + "\\b)" +
  "|\\b(?:add|include|serve|pair|accompan\\w+|place|with)\\b[^.!?]*\\b(?:sauces?|gravy|cookies?|biscuits?|marshmallows?|sprinkles|pickles?|fries|side dish\\w*)\\b", "i")
/** 단어만 고쳐서는 안전하지 않은 문장인지: 지어낸 할인·증정, 곁들임, 원산지, 수량 */
export function invented(text, words) {
  const rest = words.pattern ? text.replace(words.pattern, "supplied") : text
  return added.test(rest) || claimed.some((pattern) => pattern.test(rest))
}

// ---- 요청하지 않은 배치 ----
export const fixedLayout =
  /\b(?:cent(?:er|re)ed (?:glass|product|subject)|(?:upper|lower|top|bottom)[ -](?:left|right|band|third|corner|quadrant)|horizontal bands divide|(?:title|price|headline|product) (?:at|on|in) the (?:top|bottom|center))\b/i
export const dropLayout = (text) => text
  .replace(/\bcent(?:er|re)ed (?=(?:glass|product|subject)\b)/gi, "")
  .replace(/\b(title|price|headline|product) (?:at|on|in) the (?:top|bottom|center)\b/gi, "$1")
  .replace(/\bhorizontal bands divide\b/gi, "bands animate")
  .replace(/,?\s*(?:\b(?:in|at|on|across|along|to|towards?|into|from|near|over|under|within|through)\s+)?(?:\b(?:the|a|an|its)\s+)?\b(?:upper|lower|top|bottom)[ -](?:left|right|band|third|corner|quadrant)(?:[ -](?:corner|quadrant|third|area|side|edge|band))?\b/gi, "")

/** 고친 자리에 남은 빈칸과 문장부호를 정리한다. */
export const tidy = (text) => text
  .replace(/["'“”‘’(]\s*["'“”‘’)]/g, "").replace(/[ \t]{2,}/g, " ").replace(/\s+([,.;!?])/g, "$1").replace(/,\s*([.;!?])/g, "$1")

// ---- 채우기: 상품 사실이 없는 안전한 디자인 문단 ----
const foodNames = /카페|커피|식당|분식|베이커리|치킨|피자|라떼|아메리카노|에스프레소|에이드|주스|스무디|빙수|케이크|쿠키|도넛|와플|타르트|크루아상|샌드위치|토스트|버거|김밥|초밥|돈까스|돈가스|떡볶이|라멘|국밥|찌개|전골|볶음|구이|튀김|만두|족발|보쌈|고기|갈비|삼겹|샐러드|파스타|리조또|스테이크|카레|음식|맛집|음료|디저트|반찬|도시락/
// 한 글자 이름은 상품명 끝에 올 때만 음식으로 본다. "화면 수리", "회원권"은 음식이 아니다.
const foodEnding = /(?:밥|국|탕|면|떡|찜|회|빵|차|죽|전)(?:\s*세트)?$/
const notFood = /미용실|헤어|염색|펌(?!킨)|파마|커트|네일|속눈썹|피부\s?관리|에스테틱|마사지|왁싱|필라테스|요가(?!트)|헬스|피티|학원|과외|교습|세탁|수선|수리|꽃집|꽃다발|플라워|안경|사진관|스튜디오|병원|치과|한의원|약국|부동산|공방|의류|옷가게|세차|정비|인테리어|이삿?짐|청소/
/** true: 음식, false: 음식이 아닌 업종, undefined: 알 수 없음(식욕 표현을 쓰지 않는다) */
export function isFood(title, text = "") {
  if (notFood.test(title)) return false
  if (foodNames.test(title) || foodEnding.test(title.trim())) return true
  if (notFood.test(text)) return false
  return foodNames.test(text) ? true : undefined
}
export const safeDirection = ({ price, food }) => [
  "Create custom Hangul lettering whose strokes, counters and terminals echo the recognizable silhouette and surface of the subject, keeping every syllable readable.",
  food
    ? "Show the subject in realistic, appetizing photography with convincing texture, directional light and natural shadows."
    : "Show the subject in realistic, inviting photography with convincing texture, directional light and natural shadows.",
  "Extend the gesture of the lettering into the graphic background, and shape generous negative space so the photograph, type and color read as one connected idea.",
  price && "Give the price bold numerals related to the lettering, with strong contrast so it stays legible from a distance.",
  "Use a confident palette and a clear hierarchy that a passerby understands at a glance.",
].filter(Boolean).join(" ")
