import type { plan } from "./plan"

type Analysis = ReturnType<typeof plan>
type Evidence<T> = { value: T, factId: string }
export type ProductBrief = {
  product: Evidence<string>
  price?: Evidence<number>
  ingredient?: Evidence<string>
  placement?: string
  business?: string
  english: boolean
}

// Narrow local fallback. Compound campaigns stay on the general planner.
export function extractProduct(
  analysis: Analysis,
  memo: string,
): ProductBrief | undefined {
  if (
    analysis.question ||
    analysis.goals[0] !== "신메뉴 출시" ||
    analysis.goals.some(
      (g) => !["신메뉴 출시", "대표 메뉴 홍보"].includes(g),
    ) ||
    /할인|한정|부터|까지|제외|이상|세트|주문|예약|조건|기간|[0-9](일|월|시|개|잔)|%|[+~]/.test(
      memo,
    )
  )
    return
  const facts = analysis.facts
  const prices = facts.flatMap((f) =>
    f.prices.map((value) => ({ value, factId: f.id })),
  )
  if (prices.length > 1 || prices[0]?.value === 0) return
  const products: Evidence<string>[] = []
  const ingredients: Evidence<string>[] = []
  for (const f of facts) {
    const text = f.text.replace(
      /^(?:이번에\s*)?(?:우리\s*)?(?:.*?에서\s+)?(?=\S)/,
      "",
    )
    const launch = text.match(
      /^([가-힣A-Za-z0-9 ]{1,26}?)(?:을|를)\s*(?:새로\s*)?출시/,
    )
    const label = text.match(
      /^(?:신메뉴|신상)\s+([가-힣A-Za-z ]{1,26}?)(?=\s+(?:\d|가격)|$)/,
    )
    const name = (launch || label)?.[1].trim()
    if (name) products.push({ value: name, factId: f.id })
    const ingredient = text.match(
      /(?:^|\s)([가-힣A-Za-z]{1,16})(?:을|를)\s*사용(?:해|합니다|했|하고|$)/,
    )
    if (ingredient && !/않|말|아니|빼|없|금지|하지/.test(text))
      ingredients.push({ value: ingredient[1], factId: f.id })
  }
  if (
    products.length !== 1 ||
    ingredients.length > 1 ||
    /(?:사용|출시)(?:하지| 안)|출시가 아니/.test(memo)
  )
    return
  const product = products[0]
  const priced = facts.find((f) => f.id === prices[0]?.factId)
  if (
    priced &&
    priced.id !== product.factId &&
    !/^(?:가격|판매가|한 (?:잔|개)|[\d,]+원)/.test(priced.text)
  )
    return
  if (/(?:이랑|하고|및|그리고|말고|빼고|[와과]\s)/.test(product.value)) return
  return {
    product,
    ingredient: ingredients[0],
    price: prices[0],
    placement: memo.match(/매장 입구|카운터|창가|출입문/)?.[0],
    business: memo.match(/카페|베이커리|식당|분식점/)?.[0],
    english: !/영(?:어|문).*(?:빼|제외|없이|금지|넣지)/.test(memo),
  }
}

export function compose(brief: ProductBrief) {
  const { product, price, ingredient } = brief
  const blocks = [{ id: "product", role: "title", text: product.value }]
  if (brief.english)
    blocks.push({ id: "launch", role: "badge", text: "NEW MENU" })
  if (ingredient) {
    const unit = /라떼|라테|커피|에이드|주스|스무디|밀크티|차$/.test(
      product.value,
    )
      ? "한 잔"
      : "한 입"
    const code =
      ingredient.value.charCodeAt(ingredient.value.length - 1) - 0xac00
    const particle = code >= 0 && code % 28 && code % 28 !== 8 ? "으로" : "로"
    blocks.push({
      id: "copy",
      role: "copy",
      text: ingredient.value + particle + " 즐기는 " + unit,
    })
  }
  if (price)
    blocks.push({
      id: "amount",
      role: "price",
      text: price.value.toLocaleString("ko-KR") + "원",
    })
  return blocks
}

// Proposed copy must never override a product or numeric fact. Only approved
// phrases can reach the local renderer. Free-form model copy stays review-only.
export function checkCopy(
  brief: ProductBrief,
  blocks: ReturnType<typeof compose>,
) {
  const expected = compose(brief)
  return (
    blocks.length === expected.length &&
    expected.every((b) =>
      blocks.some(
        (v) => v.id === b.id && v.role === b.role && v.text === b.text,
      ),
    )
  )
}
