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
      /^(?:우리 (?:가게|카페|매장)(?:에|에서)? |(?:첨부한 |올린 )?사진(?:에 있는| 속) |신메뉴 |이번 주말 |오늘만 |이번 주 )+/,
      "",
    )
    .split(
      /(?:\s+가격|랑 가격|[이가]?\s*(?:신메뉴|홍보|포스터|포스텨|출시|광고)|[을를]\s+|\s+좀 |[.!?])/,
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
      source = source.replace(/[이가]?\s*신메뉴.*$/, "")
    return name(
      source.replace(/^.*?보여줘[. ]*/, "").replace(/[“"‘’”'].*$/, "").replace(/\s+/g, " "),
    )
  }
  for (const price of prices) {
    const prefix = memo.slice(cursor, price.index).replace(/^[,\s·/]+/, "")
    products.push({
      title: cleanTitle(prefix.replace(/(?:은|는)\s+$/, "")),
      price: hide ? "" : amount(price[0]),
    })
    cursor = price.index + price[0].length
  }
  if (!prices.length) products.push({ title: cleanTitle(memo), price: "" })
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
    products[0].title = cleanTitle(memo.slice(0, regular.index))
    products[0].regularPrice = first
    products[0].price = second
    products.pop()
  }
  const title = products[0].title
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
