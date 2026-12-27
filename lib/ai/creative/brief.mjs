import { clientIngredients } from "./facts.mjs"

// 금액은 원문에서만 읽는다. 할인액과 판매가는 따로 처리한다.
const digits = "영일이삼사오육칠팔구"
function amount(value) {
  // 소수 단위는 이진 부동소수점 반올림 없이 원 단위까지 계산한다.
  const decimal = value.match(/^(\d+)\.(\d+)\s*([천만])\s*원$/)
  if (decimal) {
    const places = decimal[3] === "천" ? 3 : 4
    if (decimal[2].length > places) return ""
    const won = Number(decimal[1] + decimal[2].padEnd(places, "0"))
    return Number.isSafeInteger(won) ? won.toLocaleString("ko-KR") + "원" : ""
  }
  let total = 0,
    n = 0
  for (const c of value.replace(/[,원\s]/g, "")) {
    const unit = { 만: 10000, 천: 1000, 백: 100, 십: 10 }[c]
    if (unit) {
      total += (n || 1) * unit
      n = 0
    } else n = n * 10 + (digits.includes(c) ? digits.indexOf(c) : Number(c))
  }
  return (total + n).toLocaleString("ko-KR") + "원"
}
const money =
  /(?:\d+\.\d+\s*[천만]|\d[\d,]*|[일이삼사오육칠팔구\d]*[만천백십](?:\s*[일이삼사오육칠팔구만천백십\d])*)\s*원/g
const clarify =
  "‘포스터에 넣을 문구’에 상품명과 해당 가격 또는 행사 조건을 한 줄씩 적어 주세요. 가격은 생략해도 돼요."
const exclude =
  /([가-힣A-Za-z]+?)(?:라는 글자|이라는 글자| 문구)?(?:는|은|을|를)?\s*(?:넣지 말|빼고|빼줘|제외|없이|금지)/g

// 긴 날짜·시간 구간을 먼저 찾는다. 범위를 잘라 시작·종료의 의미를 잃지 않는다.
const date = String.raw`(?:\d{4}년\s*)?\d{1,2}월\s*\d{1,2}일`
const day = String.raw`(?:평일|주말|매일|(?:매주\s*)?[월화수목금토일]요일)`
const time = String.raw`(?:(?:오전|오후|아침|저녁|낮|밤)\s*)?\d{1,2}(?:\s*시(?:\s*\d{1,2}\s*분|\s*반)?|:\d{2})`
const range = String.raw`\s*(?:부터|[~～–-])\s*`
const conditionsPattern = new RegExp([
  date + range + String.raw`(?:\d{1,2}월\s*)?\d{1,2}일(?:까지)?`,
  date + "(?:부터|까지|만)?",
  day + range + day + "(?:까지)?",
  `(?:${day}\\s*)?${time}(?:${range}${time}(?:까지)?|\\s*(?:부터|까지|이후|이전|한정))`,
  String.raw`이번\s*주말|이번 주|오늘만|오늘부터|내일까지`,
  day + "(?:부터|까지|만|\\s*한정)?",
  String.raw`(?:봄|여름|가을|겨울|시즌|계절)\s*한정|선착순\s*\d+\s*(?:명|개|팀|잔)`,
  String.raw`\d+개 구매 시|[가-힣]+ 주문 시|(?:포장|배달)(?:\s*(?:및|·|과|과 함께)\s*(?:포장|배달))?\s*(?:가능|전용|불가)`,
  String.raw`\d+(?:\.\d+)?\s*%\s*할인|(?:\d+(?:\.\d+)?\s*[천만]|[\d,]+)\s*원\s*할인(?!해|가)|[가-힣]+ 증정|특가|(?<!\d)[12]\s*\+\s*1(?!\d)`,
].join("|"), "g")
function name(text) {
  const candidate = text
    .trim()
    .replace(/[,\s:：]+$/, "")
    .replace(/(?:으로|로)\s+(?=포스터|광고|홍보)/, " ")
    .replace(
      /^(?:(?:우리|저희) (?:가게|카페|매장)(?:에|에서)? |(?:첨부한 |올린 )?사진(?:에 있는| 속) |신메뉴 |이번 주말 |오늘만 |이번 주 )+/,
      "",
    )
    .split(
      /(?:\s+가격|랑 가격|(?:(?<![볶말절])이|가)?\s*(?:신메뉴|홍보|포스터|포스텨|출시|광고)|[을를]\s+|\s+좀 |[.!?])/,
    )[0]
    .replace(/(?:이야|인데|입니다|으로|,\s*)$/, "")
    .replace(/야$/, "")
    .trim()
  return candidate &&
    !/할인|\d\s*원$|느낌|만들|주문 시|부탁|세련|글자|빼고|가격|[,%\n]|[가-힣]에\s|\s(?:넣|아주|진짜|엄청|고급|시원|힙|따뜻|귀엽|부탁|해줘|만들)|으로$|하고 싶/.test(
      candidate,
    )
    ? candidate
    : ""
}

// ---- 사장님 말투에서 메뉴 이름 찾기 ----
// 메뉴 이름을 가리키는 말(나왔어요, 가격은 …)이 있을 때만 읽는다. 후보가 서로 다르면 고르지 않고 되묻는다.
const ending = String.raw`(?:[아어여해]요|(?:에|예|네|세|데|게|걸|거든|려|봐|줘|돼|와|가|구)요|니다|니까|(?:는|은|인|한|던)데|거든|[있없]어|[았었였했됐왔났갔]\S{1,3}|팔아|[있하이]고|[라해아어워와여려져]서|이라|면서)`
// 이름으로 보기 어려운 글: 인사, 문장, 가게 소개
const sentence = new RegExp(
  String.raw`안녕|반갑|반가|수고|고생|감사|고맙|여보세요|부탁|문의|처음(?!처럼)|사장(?:님|입|이)|[~^!?ㅎㅋㅠㅜ]` +
  String.raw`|\S*${ending}(?=\s|$)|\S(?:에서|에게|에는)(?=\s|$)` +
  String.raw`|(?:^|\s)(?:저희|저는|제가|여기|이번에?|혹시|드디어|이제|요즘|오늘|새로|그리고|직접|(?:가게|카페|매장|식당)\S?)(?=\s)`,
)
// 메뉴 이름 바로 앞까지의 꾸밈말. 마지막 하나까지 떼어 낸다.
const leading = new RegExp(String.raw`^.*(?:^|\s)(?:\S*(?:에서|에게|에는|에선|에도|부터|까지|마다|으로|만든|담은|넣은|나온|메뉴로|가게|카페|매장|식당|빵집|분식집|${ending})|\S+(?:은|는|도|께|에|의|을|를)|저희|우리|저는|제가|여기|이번|새|새로|새로운|드디어|이제|요즘|오늘|내일|직접|정성껏|열심히|매일|아주|정말|진짜|너무|또|그리고|혹시|신메뉴|신상|메뉴|대표|인기|이|그)(?=\s)`)
const generic = /(?:적인|스러운|있는|하는|한|좋은|예쁜)$|(?:^|\s)(?:신?메뉴|신상|신제품|제품|상품|음식|음료|디저트|가격|정가|행사|이벤트|할인|포스터|홍보|광고|전단지?|사진|로고|거|것|걸|게|뭐|하나|여러|장사|영업|오픈|포장|배달|손님\S*|\S*(?:카페|가게|식당|매장|분식집|빵집|역|근처|앞|옆))$/
// 이름이 될 수 없는 말만 있는 경우: "카페", "이 사진", "3마리"
const notName = /^(?:(?:이|그|저|제|첨부|올린)\s*)?(?:신?메뉴|신상|제품|상품|음식|음료|디저트|가게|카페|매장|식당|사진|로고|가격|하나|봄|여름|가을|겨울|시즌|연말|크리스마스)$|^(?:한|두|세|네|다섯|열|\d+)\s*(?:개|잔|마리|그릇|판|접시|조각|인분|줄|봉지|팩|병|컵|장)(?:에|당|씩)?$/
const selling = String.raw`(?:(?:새로|이번에|막|처음|직접|새롭게|오늘|드디어)\s+)*(?:나왔|나와|나옵|출시|개시|선보|론칭|런칭|시작|추가|준비했|내놨|내놓|만들었)`
const copula = "(?:이에요|예요|에요|입니다|이고|인데|이라고|라고|이야|야)"

// 받침을 보고 조사만 뗀다. "떡볶이", "계란말이"의 '이'는 이름의 일부다.
function dropParticle(text) {
  const [, stem, particle] = text.match(/^(.*?[가-힣])(은|는|이|가|을|를|도|으로|로)$/) ?? []
  if (!stem || (particle === "이" && /[볶말절]$/.test(stem))) return text
  const closed = (stem.charCodeAt(stem.length - 1) - 0xac00) % 28 > 0
  const fits = { 은: closed, 이: closed, 을: closed, 으로: closed, 는: !closed, 가: !closed, 를: !closed }
  return fits[particle] ?? true ? stem : text
}
function menuName(text) {
  let value = text.replace(/^[,\s]+|[,\s:]+$/g, "")
  value = dropParticle(value.replace(leading, "").replace(/\s*(?:이라는|라는|이라고|라고|\s팔기)$/, "").trim())
  if (value.length > 20 || value.split(/\s+/).length > 4 || !/[가-힣A-Za-z]{2}/.test(value)) return ""
  if (/[₩\n%"“”‘’']/.test(value) || sentence.test(value) || generic.test(value) || notName.test(value)) return ""
  // 둘 이상을 묶어 말하면 가격의 대상이 모호하다.
  if (/(?:랑|하고|와|과|및)\s+\S/.test(value) && !/세트|묶음|콤보|모둠/.test(value)) return ""
  return value
}
function spokenTitle(memo, conditions) {
  let text = memo.replace(money, " ₩ ")
  for (const condition of conditions) text = text.replace(condition.replace(money, " ₩ "), " , ")
  const clauses = text
    .split(new RegExp(String.raw`[.!?~\n,ㅎㅋㅠㅜ^()]+|(?<=\S${ending})\s+`))
    .map((clause) => clause.replace(/\s+/g, " ").trim())
    .filter(Boolean)
  // 새로 나온 메뉴와 가격이 붙은 메뉴를 먼저 믿는다. 그다음 파는 메뉴, 마지막으로 홍보할 메뉴를 본다.
  const strong = [], sold = [], wanted = []
  const read = (list, clause, pattern) => {
    const name = menuName(clause.match(pattern)?.[1] ?? "")
    if (name) list.push(name)
  }
  for (const clause of clauses) {
    read(strong, clause, new RegExp("^(.+?)\\s+" + selling))
    read(strong, clause, new RegExp(String.raw`(?:(?:신메뉴|메뉴|이름|신상)(?:은|는|이|가)|나온|출시한|출시된|개발한)\s+(.+?)${copula}(?:\s|$)`))
    read(strong, clause, /^(.+?)\s*(?:가격(?:은|이)?\s*)?(?:(?:한|\d+)\s*(?:잔|개|그릇|판|접시|조각|마리)에?\s*)?₩/)
    read(strong, clause, /₩\s*짜리\s+(.+?)(?:\s+(?:포스터|홍보|광고)|$)/)
    read(strong, clause, /(?:가게|카페|매장|식당)에\s+(.+?)\s+신메뉴/)
    read(sold, clause, /^(.+?)\s*(?:판매|팔고|팔아|팝니다)/)
    read(wanted, clause, /^(.+?)\s*(?:포스터|포스텨|홍보|광고|전단|알리|소개)/)
  }
  const names = [strong, sold, wanted].find((list) => list.length) ?? []
  const longest = names.toSorted((a, b) => b.length - a.length)[0] ?? ""
  return names.every((name) => longest.endsWith(name)) ? longest : ""
}

export function interpret(memo, written = "") {
  const forbidden = Array.from(memo.matchAll(exclude), (m) => m[1])
  const hide = forbidden.includes("가격") || /상품명만/.test(memo)
  const conditions = [...new Set(memo.match(conditionsPattern) ?? [])]
  const launch = /신메뉴/.test(memo) && !forbidden.includes("신메뉴")
  const required = [
    ...(launch ? ["신메뉴"] : []),
    ...conditions,
    ...Array.from(
      memo.matchAll(
        /[“"‘']([^“”"‘’'\n]+)[”"’'](?:도|을|를)?\s*(?:꼭|필수|넣)/g,
      ),
      (m) => m[1],
    ),
  ]
  const amounts = [...memo.matchAll(money)]
  const prices = amounts.filter(
    (m) => !/^\s*할인(?!해|가)/.test(memo.slice(m.index + m[0].length)),
  )
  const products = []
  let cursor = 0
  const cleanTitle = (text) => {
    let source = text.replace(exclude, "").replace(/^.*?말고\s*/, "")
    for (const condition of conditions) source = source.replace(condition, " ")
    if (source.includes("신메뉴") && !source.startsWith("신메뉴"))
      source = source.replace(/(?:(?<![볶말절])이|가)?\s*신메뉴.*$/, "")
    return name(
      source.replace(/^.*?보여줘[. ]*/, "").replace(/[“"‘’”'].*$/, "").replace(/\s+/g, " "),
    )
  }
  // 인사말이나 문장이 섞인 글은 메뉴 이름을 가리키는 말이 분명할 때만 읽는다.
  const titleOf = (text, whole = text) => {
    // "우리 가게 라떼 포스터 부탁해요"처럼 앞뒤에 붙는 짧은 말은 문장으로 보지 않는다.
    let plain = text.replace(/^\s*(?:우리|저희) (?:가게|카페|매장)(?:에|에서)? /, "")
      .replace(/\s*(?:포스터|포스텨|홍보|광고|전단)[\s\S]*$/, "")
    for (const condition of conditions) plain = plain.replace(condition, " ")
    const title = cleanTitle(text.replace(/(?:은|는)\s+$/, ""))
    // "딸기를 듬뿍 넣은 케이크 7000원"에서 재료를 이름으로 읽지 않는다.
    const described = prices.length > 0 && /[가-힣][을를]\s+\S/.test(plain)
    return title && !described && !sentence.test(plain.replace(exclude, "").trim()) && !notName.test(title)
      ? title
      : spokenTitle(whole.replace(exclude, ""), conditions)
  }
  for (const price of prices) {
    const prefix = memo.slice(cursor, price.index).replace(/^[,\s·/]+/, "")
      .replace(cursor ? /^(?:이고요?|이구요?|이며|이에요|입니다|이야)(?=[,.\s])[,.\s]*/ : "", "")
    products.push({
      title: titleOf(prefix, prices.length > 1 ? prefix + " " + price[0] : memo),
      price: hide ? "" : amount(price[0]),
    })
    cursor = price.index + price[0].length
  }
  if (!prices.length) products.push({ title: titleOf(memo), price: "" })
  const explicit = written
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
  // 같은 메뉴에 두 가격이 명시된 경우에만 정상가와 할인가로 묶는다.
  // 금액 두 개만 있거나 '할인해서' 같은 모호한 연결은 기존대로 보완 요청한다.
  const regular = prices.length === 2 && memo.slice(0, prices[0].index).match(/(정상가|정가)\s*[:：]?\s*$/)
  const sale = regular && memo.slice(prices[0].index + prices[0][0].length, prices[1].index)
    .match(/^[,\s→-]*(할인가|행사가|판매가)\s*[:：]?\s*$/)
  if (sale) {
    const first = products[0].price
    const second = products[1].price
    if (!explicit.length && !hide && Number(first.replace(/[,원]/g, "")) <= Number(second.replace(/[,원]/g, "")))
      return { error: clarify }
    const before = memo.slice(0, regular.index)
    products[0].title = titleOf(before, before + " " + prices[0][0])
    products[0].regularPrice = first
    products[0].price = second
    products.pop()
  }
  const title = products[0].title
  // 메뉴 이름을 확신할 수 없으면 추측하지 않고 되묻는다.
  if (!explicit.length && products.some((p) => !p.title)) return { error: clarify }
  const unparsed = memo.replace(conditionsPattern, "").replace(money, "")
  // 명확한 이름이 없는 행사, 가격의 대상이 모호한 요청은 예약 전에 되묻는다.
  if (
    !explicit.length &&
    (!memo.trim() ||
      amounts.some((m) => {
        const won = amount(m[0])
        return !won || !Number.isSafeInteger(Number(won.replace(/[,원]/g, ""))) ||
          (m[0].includes(",") && !/^\d{1,3}(?:,\d{3})+\s*원$/.test(m[0])) ||
          /\d\.$/.test(memo.slice(0, m.index))
      }) ||
      /(?:^|\s)-\d+(?:\.\d+)?\s*[만천]?\s*원/.test(memo) ||
      [...memo.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].some(m => Number(m[1]) > 100))
  )
    return { error: clarify }
  if (
    !explicit.length &&
    ((prices.length === 1 && /(?:랑|와|과|및)\s+\S+/.test(title) && !/세트|묶음|콤보|모둠/.test(title)) ||
      /^(?:\d[\d,]*\s*원|포장 주문 시|오늘만|이번 주말|할인|신메뉴|포스터|광고|홍보)\s*$/.test(
        memo,
      ))
  )
    return { error: clarify }
  if (
    !explicit.length &&
    ((!title && !/[가-힣A-Za-z]/.test(unparsed)) ||
      (products.length > 1 &&
      products.some(
        (p) => !p.title || /\s*(?:할인해서|및|랑 |와 |과 )/.test(p.title),
      )) ||
      /할인|증정|%|기간|한정/.test(sale ? unparsed.replace(sale[1], "") : unparsed) ||
      (!title && (sale || /할인|증정|%|기간|한정/.test(memo))) ||
      (/^(?:포스터|홍보|만들어|광고 만들어)/.test(memo) && !title))
  )
    return { error: clarify }
  if (explicit.length && required.some((item) => !written.includes(item)))
    return { error: clarify }
  if (
    explicit.some(
      (line) =>
        forbidden.some((word) => line.includes(word)) ||
        (hide && (line.match(money) || line.includes("₩"))),
    )
  )
    return { error: "직접 쓴 문구와 빼 달라고 한 내용을 확인해 주세요." }
  if (
    !explicit.length &&
    products.some((product) =>
      forbidden.some((word) => product.title.includes(word)),
    )
  )
    return { error: clarify }
  if (
    !explicit.length &&
    products.some((p) => p.title && /\d[\d,]*\s*원/.test(p.title))
  )
    return { error: clarify }
  const lines = explicit.length
    ? explicit
    : !title
      ? []
      : [
          ...(sale && !hide ? [title, regular[1] + " " + products[0].regularPrice, sale[1] + " " + products[0].price]
            : products.flatMap((p) => [p.title, p.price].filter(Boolean))),
          ...required,
        ]
  return {
    products,
    conditions,
    required,
    forbidden,
    lines,
    hide,
    purpose: conditions.length ? "행사" : launch ? "신메뉴" : "상품 홍보",
    ingredients: clientIngredients(memo.replace(exclude, "")),
    preferences:
      memo.match(
        /(?:힙|강렬|빈티지|고급|시원|따뜻|미니멀|귀여|레트로|이탈리아)\S*/g,
      ) ?? [],
    creative: [
      "photography",
      "lettering",
      "composition",
      "palette",
      "graphics",
    ],
  }
}
