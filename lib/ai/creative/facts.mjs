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

// 디자인 면·글자·선을 가리키는 말. 색 단어가 이 말을 꾸밀 때만 재료가 아닌 색으로 봅니다.
const gap = "(?:(?:flat|matte|quiet|empty|upper|lower|thick|thin|bold|brush|brushed|curved|custom|hangul|soft|wide|broad|open|calm|clean|deep|pale|oval|circular|solid|negative|painted|paper|heavy|large|small|hand-drawn)\\s+){0,3}"
const surface = "(?:void|pocket|space|plane|canvas|divide|seam|edge|band|ribbon|stripe|line|stroke|brushwork|lettering|letterform|letter|typography|type|title|headline|numeral|figure|oval|ellipse|circle|arc|crescent|curve|shape|form|block|panel|field|stage|mass|wash|ink|paper|ground|backdrop|background|expanse|area|zone|surface|accent|contrast|swoosh|sweep|motif|glow)(?:e?s)?"
const onSurface = new RegExp("^[\\s-]+" + gap + surface + "\\b", "i")
const edible = /\b(?:filling|layer|topping|topped|foam|sauce|icing|drizzl\w*|whipped|fresh|pour\w*|dollop\w*|swirl\w*|spoon\w*|melt\w*|drip\w*|edible|cheese|puff|cake|soup|drink)\b/i
const hue = "(?:red|crimson|scarlet|orange|amber|gold|golden|yellow|green|teal|blue|navy|purple|pink|white|ivory|black|brown|beige|gr[ae]y)"
// "70% of the canvas width"는 크기입니다. 할인율은 이 모양에 걸리지 않습니다.
export const canvasPercent = /\b\d{1,3}\s*%(?=\s+(?:of\s+)?(?:the\s+)?(?:(?:canvas|poster|frame|page|image|total|full)\s+)?(?:width|height|area|canvas|frame|poster)\b)/gi

function isColorUse(text, match) {
  const suffix=text.slice(match.index+match[0].length)
  const word=match[0].toLowerCase()
  if (/^(?:hot|cold)$/.test(word) &&
      (new RegExp("^\\s+(?:"+hue+"\\s+){1,2}"+gap+surface+"\\b","i").test(suffix) ||
       /^\s+(?:specular\s+)?(?:highlights?|rim light|tones?|hues?|contrast)\b/i.test(suffix))) return true
  if (word==="milk" && new RegExp("^[\\s-]+"+hue+"\\b","i").test(suffix)) return true
  if (word==="organic" &&
      /^,?\s+(?:(?:curved|flowing|hand-drawn|brush|rounded|soft|loose|continuous|fluid|ink)\s+){0,2}(?:ribbons?|curves?|shapes?|strokes?|lines?|edges?|lettering|contours?|motion|flow|rhythm|movement)\b/i.test(suffix)) return true
  if (word==="free" &&
      (/^-(?:flowing|form|floating|standing|hand)\b/i.test(suffix) || /^\s+(?:space|area)\b/i.test(suffix) ||
       /^\s+(?:of|from)\s+(?:(?:any|all|extra|visual|added|other)\s+){0,2}(?:clutter|ornaments?|decorations?|text|distractions?|noise|borders?|objects|props|graphics)\b/i.test(suffix))) return true
  if (word==="fall" && (/^-?off\b/i.test(suffix.trimStart()) ||
      /\bshadows?\s+$/i.test(text.slice(0,match.index)) &&
      /^\s+(?:diagonally|softly|gently|away|left|right|down|downwards?|long|short)\b/i.test(suffix))) return true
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
  return (color || onSurface.test(after)) && !edible.test(context)
}

export function unsupportedClaims(text, sources) {
  text = text.replace(canvasPercent, "relative")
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

export function repairVisual(text, sources, check = (sentence) => unsupportedClaims(sentence, sources)) {
  const removed = []
  const clean = text.split(/(?<=[.!?;])\s+/u).filter(sentence => {
    const reasons = check(sentence)
    if (!reasons.length) return true
    removed.push({ sentence, reasons })
    return false
  }).join(" ").trim()
  return { clean, removed }
}

// ---- /creative 기획 전용 재료 규칙 (Phase 11B) ----
// 사용자가 상품명이나 메모에 직접 적은 재료만 그릴 수 있습니다. [영어 이름, 영어 표현, 한국어 표현, 색 이름으로도 쓰는지]
const foods = [
  ["ice cream", "ice[- ]cream", "아이스크림"],
  ["strawberry", "strawberr(?:y|ies)|berr(?:y|ies)", "딸기", true],
  ["blueberry", "blueberr(?:y|ies)|berr(?:y|ies)", "블루베리", true],
  ["raspberry", "raspberr(?:y|ies)|berr(?:y|ies)", "라즈베리|산딸기", true],
  ["mint", "mint", "민트", true],
  ["ice", "(?:crushed )?ice(?:[- ]cubes?)?", "얼음|아이스(?!크림)"],
  ["egg", "eggs?|yolks?", "달걀|계란"],
  ["cucumber", "cucumbers?", "오이"],
  ["seaweed", "seaweed|nori|laver", "김가루|김밥|조미김|구운 ?김|미역"],
  ["steam", "steam(?:ing|y)?", "모락|뜨거운|뜨끈|따끈|김이 나"],
  ["sesame", "sesame", "참깨|통깨|깨소금"],
  ["scallion", "scallions?|(?:green|spring) onions?", "대파|쪽파|파채"],
  ["onion", "onions?", "양파"],
  ["garlic", "garlic", "마늘"],
  ["chili", "chill?i(?:es|s)?|pepper flakes|gochugaru", "고추(?!장)|고춧가루"],
  ["pear", "pears?", "배채"],
  ["radish", "radish(?:es)?", "무절임|절임무|깍두기|무채"],
  ["kimchi", "kimchi", "김치"],
  ["beef", "beef|brisket|steak", "소고기|쇠고기|한우|차돌|스테이크|불고기"],
  ["pork", "pork", "돼지|삼겹|제육|돈가스|돈까스"],
  ["chicken", "chicken", "치킨|닭"],
  ["shrimp", "shrimps?|prawns?", "새우"],
  ["salmon", "salmon", "연어", true],
  ["tuna", "tuna", "참치"],
  ["fish cake", "fish ?cakes?", "어묵|오뎅"],
  ["tofu", "tofu", "두부"],
  ["cheese", "chees[ey]|mozzarella|parmesan", "치즈"],
  ["butter", "butter", "버터", true],
  ["milk", "milk(?:y)?", "우유|밀크", true],
  ["cream", "cream", "(?<!아이스)크림(?! ?(?:색|빛|톤|컬러|배경))", true],
  ["basil", "basil", "바질"],
  ["parsley", "parsley", "파슬리"],
  ["rosemary", "rosemary", "로즈마리"],
  ["herb", "herbs?", "허브"],
  ["tomato", "tomato(?:es)?", "토마토", true],
  ["lettuce", "lettuce", "상추"],
  ["mushroom", "mushrooms?", "버섯"],
  ["olive", "olives?", "올리브(?! ?(?:색|그린|톤))", true],
  ["lemon", "lemons?", "레몬", true],
  ["peach", "peach(?:es)?", "복숭아", true],
  ["mango", "mango(?:es)?", "망고", true],
  ["cherry", "cherr(?:y|ies)", "체리", true],
  ["grape", "grapes?", "포도", true],
  ["apple", "apples?", "사과", true],
  ["banana", "bananas?", "바나나", true],
  ["chocolate", "chocolate|cocoa", "초콜릿|초코|코코아", true],
  ["caramel", "caramel", "캐러멜|카라멜", true],
  ["honey", "honey", "꿀", true],
  ["vanilla", "vanilla", "바닐라", true],
  ["matcha", "matcha|green tea", "말차|녹차", true],
  ["coffee bean", "coffee beans?", "원두"],
  ["nut", "nuts?|almonds?|walnuts?|pistachios?|peanuts?", "견과|아몬드|호두|피스타치오|땅콩"],
  ["cinnamon", "cinnamon", "시나몬|계피", true],
  ["potato", "potato(?:es)?|french fries", "감자"],
  ["bacon", "bacon", "베이컨"],
  ["corn", "corn", "옥수수"],
].map(([name, en, ko, color]) => ({ name, en, ko, color }))

// "민트는 빼줘", "얼음 없이"처럼 빼 달라고 한 재료는 적었어도 쓰지 않습니다.
const refused = /^(?:\s*(?:이나|나|랑|이랑|와|과|하고|,|·)\s*[가-힣]{1,6}?)*\s*(?:같은\s*[건거것]\s*)?(?:[은는이가을를도]\s*)?(?:없이|없는|없게|말고|제외|빼|안\s|넣지|금지|쓰지|그리지|아닌|아니)/u
export function clientIngredients(text) {
  const source = String(text || "").normalize("NFC")
  const named = foods.filter(({ en, ko }) => {
    const hits = [...source.matchAll(new RegExp("(?:" + ko + ")|\\b(?:" + en + ")\\b", "giu"))]
    return (
      hits.length > 0 &&
      hits.every((m) => !refused.test(source.slice(m.index + m[0].length)))
    )
  })
  return named.map(({ name }) => name)
}

// 원래 뜨겁게 내는 메뉴. 차가운 메뉴가 하나라도 섞이면 뜨거운 표현을 허용하지 않는다.
const hotMenu = /라멘|라면(?!땅|과자)|국밥|찌개|전골|우동|칼국수|수제비|떡볶이|짬뽕|쌀국수|뚝배기|육개장|(?:해장|순대|순댓|미역|만두|만둣|된장|떡)국|(?<![설사])탕(?!후루|종|비)/
const coldMenu = /냉(?!이|동|장)|빙수|아이스|얼음|차가운|차갑|콜드|물회|비빔(?:면|라면|우동|국수)|\biced?\b/i
export const servedHot = (lines, request = "") =>
  lines.some((line) => hotMenu.test(line)) && !coldMenu.test([...lines, request].join("\n"))
export const forbiddenExamples = (allowed) =>
  ["ice", "mint", "cream", "milk foam", "steam", "seaweed", "egg", "cucumber", "sesame", "scallion", "cheese", "herb"]
    .filter((name) => !allowed.includes(name))

// 인쇄할 문구를 디자인 칸에 숨겨 넣는 경우. 승인된 문구와 획 이름(ㅇ, ㄹ)만 통과합니다.
function hiddenCopy(text, copy) {
  const quoted = [...text.matchAll(/["“”]([^"“”]{1,80})["“”]|(?<![\p{L}\d])['‘]([^'‘’]{1,80})['’](?![\p{L}\d])/gu)].map((m) => m[1] ?? m[2])
  const words = [
    ...quoted.filter((value) => [...value.trim()].length > 1),
    ...(text.match(/[가-힣]{2,}/g) || []),
    ...(text.match(/\b(?:NEW|SALE|BEST|HOT|OPEN|EVENT|FREE)\b/g) || []),
  ]
  return words.filter((word) => !copy.includes(word.trim()))
}
const offers =
  /\b(?:half[- ]price|percent off|buy one|special offer|coupons?|giveaway|bonus|new (?:menu|arrival|item)|best[- ]sell\w+|homemade|house[- ]made|premium (?:quality|ingredients?)|freshly (?:made|baked|picked)|all[- ]natural|farm[- ]fresh)\b/gi

// 젓가락 같은 도구는 되지만 손과 사람은 그리지 않습니다. "hands off to the price" 같은 동사는 제외합니다.
const people =
  /\b(?:fingers?|chefs?|human (?:hands?|figures?)|hands(?!\s+(?:off|over|the|it|down)\b)|hand\s+(?:hold|lift|grip|pour|reach|pull|pinch)\w*|(?:a|the|one|another) (?:hand|person|man|woman|child|model)(?![\s-]+(?:drawn|painted|lettered|cut|brushed|made)))\b/gi

// unsupportedClaims보다 엄격합니다. 재료를 하나씩 대조하므로 딸기를 적었다고 크림까지 허용되지 않습니다.
// hot: 원래 뜨거운 메뉴라서 온도를 말해도 되는지. "hot deal"이나 "hot sauce"는 온도가 아니다.
const hotServing = /\bhot\b(?!,?\s+(?:new\s+)?(?:deals?|prices?|offers?|items?|picks?|sellers?|sales?|sauces?|peppers?|chill?i\w*|menus?)\b)/g
// confirmed: 사용자가 직접 적어 확정된 말(정규식)
export function designClaims(text, { allowed = [], copy = "", hot = false, confirmed = null } = {}) {
  let rest = copy.split(/\r?\n/).filter(Boolean).reduce((value, line) => value.replaceAll(line, "copy"), text)
  if (hot) rest = rest.replace(hotServing, "warm")
  if (confirmed) rest = rest.replace(confirmed, "supplied")
  const found = []
  for (const { name, en } of foods)
    if (allowed.includes(name))
      rest = rest.replace(
        new RegExp("(?:\\b(?:slices|halves|pieces) of (?:fresh |whole )?)?\\b(?:" + en + ")\\b(?:\\s+(?:slices|halves|pieces))?", "gi"),
        "subject",
      )
  for (const { name, en, color } of foods) {
    if (allowed.includes(name)) continue
    for (const match of rest.matchAll(new RegExp("\\b(?:" + en + ")\\b", "gi"))) {
      if (name === "cream" && isColorUse(rest, match)) continue
      const after = rest.slice(match.index + match[0].length)
      const near = rest.slice(Math.max(0, match.index - 36), match.index) + after.slice(0, 36)
      const asColor =
        new RegExp("^[\\s-]+(?:" + hue + "|colou?r(?:ed)?|tone|hue|tint|shade)\\b", "i").test(after) ||
        (color && !edible.test(near) &&
          (/^\s*\(?#[a-f\d]{3,6}\b/i.test(after) || onSurface.test(after)))
      if (!asColor && !isNegated(rest, match.index, match[0].length))
        found.push("ingredients:" + match[0])
    }
  }
  for (const match of rest.matchAll(offers))
    if (!isNegated(rest, match.index, match[0].length)) found.push("promotion:" + match[0])
  for (const match of rest.matchAll(people))
    if (!isNegated(rest, match.index, match[0].length)) found.push("people:" + match[0])
  found.push(...hiddenCopy(text, copy).map((word) => "hidden-copy:" + word))
  return [...new Set([...unsupportedClaims(rest, new Map()), ...found])]
}
