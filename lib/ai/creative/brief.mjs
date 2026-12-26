import { clientIngredients } from "./facts.mjs"

// 금액은 원문에서만 읽는다. 할인액과 판매가는 따로 처리한다.
const digits = "영일이삼사오육칠팔구"
function amount(value) {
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
  /(?:\d[\d,]*|[일이삼사오육칠팔구\d]*[만천백십](?:\s*[일이삼사오육칠팔구만천백십\d])*)\s*원/g
const clarify =
  "‘포스터에 넣을 문구’에 상품명과 해당 가격 또는 행사 조건을 한 줄씩 적어 주세요. 가격은 생략해도 돼요."
const exclude =
  /([가-힣A-Za-z]+?)(?:라는 글자|이라는 글자| 문구)?(?:는|은|을|를)?\s*(?:넣지 말|빼고|빼줘|제외|없이|금지)/g
function name(text) {
  const candidate = text
    .trim()
    .replace(/[,\s]+$/, "")
    .replace(
      /^(?:우리 (?:가게|카페|매장)(?:에|에서)? |사진에 있는 |신메뉴 |이번 주말 |오늘만 |이번 주 )+/,
      "",
    )
    .split(
      /(?:\s+가격|랑 가격|[이가]?\s*(?:신메뉴|홍보|포스터|출시)|[을를]\s+|\s+좀 |[.!?])/,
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
  const conditions =
    memo.match(
      /(?:이번\s*주말|이번 주|오늘만|오늘부터|내일까지|주말 한정|[월화수목금토일]요일(?:부터|까지|만)?|선착순\s*\d+명|\d+시(?:부터|까지)|\d+개 구매 시|[가-힣]+ 주문 시|\d+월\s*\d+일(?:까지)?|\d+\s*%\s*할인|[\d,]+\s*원\s*할인(?!해서)|[가-힣]+ 증정|특가|[12]\+1)/g,
    ) ?? []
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
    (m) => !/^\s*할인(?!해서)/.test(memo.slice(m.index + m[0].length)),
  )
  const products = []
  let cursor = 0
  const cleanTitle = (text) => {
    let source = text.replace(exclude, "").replace(/^.*?말고\s*/, "")
    for (const condition of conditions) source = source.replace(condition, " ")
    if (source.includes("신메뉴") && !source.startsWith("신메뉴"))
      source = source.replace(/[이가]?\s*신메뉴.*$/, "")
    return name(
      source.replace(/^.*?보여줘[. ]*/, "").replace(/[“"‘’”'].*$/, ""),
    )
  }
  for (const price of prices) {
    const prefix = memo.slice(cursor, price.index).replace(/^[,\s]+/, "")
    products.push({
      title: cleanTitle(prefix),
      price: hide ? "" : amount(price[0]),
    })
    cursor = price.index + price[0].length
  }
  if (!prices.length) products.push({ title: cleanTitle(memo), price: "" })
  const explicit = written
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
  const title = products[0].title
  // 명확한 이름이 없는 행사, 가격의 대상이 모호한 요청은 예약 전에 되묻는다.
  if (
    !explicit.length &&
    prices.some(
      (m) => !Number.isSafeInteger(Number(amount(m[0]).replace(/[,원]/g, ""))),
    )
  )
    return { error: clarify }
  if (
    !explicit.length &&
    (prices.some(
      (m) => !/^\d{1,3}(?:,\d{3})+\s*원$/.test(m[0]) && m[0].includes(","),
    ) ||
      (/(?:랑|와|과|및)\s+\S+\s+\d/.test(memo) && prices.length === 1) ||
      /^(?:\d[\d,]*\s*원|포장 주문 시|오늘만|이번 주말|할인|신메뉴|포스터|광고|홍보)\s*$/.test(
        memo,
      ))
  )
    return { error: clarify }
  if (
    !explicit.length &&
    ((prices.length > 1 &&
      products.some(
        (p) => !p.title || /\s*(?:할인해서|및|랑 |와 |과 )/.test(p.title),
      )) ||
      (/할인|증정|%|기간|한정/.test(memo) &&
        (!title ||
          !conditions.length ||
          /할인|증정|%|기간|한정/.test(
            conditions.reduce((s, c) => s.replace(c, ""), memo),
          ))) ||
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
          ...products.flatMap((p) => [p.title, p.price].filter(Boolean)),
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
