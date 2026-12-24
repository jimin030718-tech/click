const principles = [
  {
    id: "product-led-composition",
    tags: ["beverage", "cafe", "bakery", "dessert", "restaurant", "product", "launch"],
    summary:
      "Let the product's silhouette, scale, and crop drive the layout; position the title where it complements rather than hides the product.",
    evidenceReferenceIds: ["REF-001", "REF-004", "REF-009", "REF-031", "REF-035", "REF-041", "REF-051"],
  },
  {
    id: "palette-from-product-and-brand-mood",
    tags: ["beverage", "cafe", "bakery", "dessert", "premium", "seasonal", "brand", "minimal", "retro"],
    summary:
      "Build a small palette from the product and requested brand mood; use contrast deliberately instead of defaulting to beige or primary colors.",
    evidenceReferenceIds: ["REF-006", "REF-011", "REF-012", "REF-017", "REF-031", "REF-046", "REF-049"],
  },
  {
    id: "type-hierarchy-before-decoration",
    tags: ["typography", "price", "storefront", "launch", "promotion", "high-contrast", "information-dense", "retro"],
    summary:
      "Make the menu name and price legible at a glance; use one expressive type treatment and keep decorative labels subordinate.",
    evidenceReferenceIds: ["REF-001", "REF-005", "REF-009", "REF-021", "REF-035", "REF-051"],
  },
  {
    id: "food-texture-through-light",
    tags: ["bakery", "dessert", "restaurant", "product", "premium", "photography"],
    summary:
      "Use directional light, close framing, and a background with sufficient separation to show the food's visible texture without inventing ingredients.",
    evidenceReferenceIds: ["REF-031", "REF-034", "REF-036", "REF-041", "REF-043", "REF-052"],
  },
  {
    id: "purposeful-seasonal-graphics",
    tags: ["seasonal", "event", "limited", "reservation", "promotion", "dessert"],
    summary:
      "Add seasonal graphics only when the brief calls for them, and keep them secondary to the product and confirmed offer details.",
    evidenceReferenceIds: ["REF-033", "REF-038", "REF-042", "REF-047", "REF-048", "REF-049"],
  },
  {
    id: "expressive-lettering-with-readable-price",
    tags: ["hand-lettering", "casual", "cafe", "typography", "distinctive"],
    summary:
      "Use hand-drawn or brush-like lettering when it fits the requested shop mood; keep price typography separate and easy to scan.",
    evidenceReferenceIds: ["REF-009", "REF-033", "REF-035", "REF-040"],
  },
]

const keywordTags = [
  { tag: "beverage", pattern: /drink|beverage|음료|라떼|커피|차|주스|에이드|tea|coffee/i },
  { tag: "cafe", pattern: /cafe|카페|커피숍/i },
  { tag: "bakery", pattern: /bakery|베이커리|빵|크루아상|크로와상|식빵|도넛/i },
  { tag: "dessert", pattern: /dessert|디저트|케이크|케익|빙수|아이스크림|타르트/i },
  { tag: "restaurant", pattern: /restaurant|식당|한식|버거|햄버거|국밥|찌개|면|피자|치킨/i },
  { tag: "seasonal", pattern: /season|시즌|계절|봄|여름|가을|겨울|크리스마스/i },
  { tag: "event", pattern: /event|행사|이벤트/i },
  { tag: "limited", pattern: /limited|한정|기간 한정|신메뉴|출시/i },
  { tag: "reservation", pattern: /예약|사전 주문|preorder/i },
  { tag: "promotion", pattern: /promotion|프로모션|할인|세트|특가|행사/i },
  { tag: "premium", pattern: /premium|고급|프리미엄|세련|차분|정교/i },
  { tag: "brand", pattern: /brand|브랜드|매장 분위기|정체성/i },
  { tag: "storefront", pattern: /매장 입구|입구|거리|가까이|먼 거리|storefront|window/i },
  { tag: "price", pattern: /price|가격|원\b|할인/i },
  { tag: "typography", pattern: /type|letter|글자|타이포|서체|레터링|붓글씨|손글씨/i },
  { tag: "hand-lettering", pattern: /hand.?letter|손글씨|붓글씨|커스텀 레터링|수작업/i },
  { tag: "casual", pattern: /casual|편안|친근|캐주얼|동네/i },
  { tag: "distinctive", pattern: /distinctive|개성|독창|실험|과감/i },
  { tag: "high-contrast", pattern: /contrast|강렬|강한 대비|눈에 띄|주목/i },
  { tag: "photography", pattern: /photo|사진|촬영|조명|질감|텍스처/i },
  { tag: "minimal", pattern: /minimal|미니멀|절제|여백 중심/i },
  { tag: "retro", pattern: /retro|복고|레트로|빈티지/i },
]

const generalTags = ["product", "typography"]

function contextText(context) {
  if (!context || typeof context !== "object") return ""
  return Object.values(context)
    .flatMap((value) =>
      typeof value === "string"
        ? [value]
        : Array.isArray(value)
          ? value.filter((item) => typeof item === "string")
          : [],
    )
    .join(" ")
}

export function selectReferencePrinciples(context, limit = 3, reviewed) {
  if (reviewed) {
    if (!Number.isInteger(limit) || limit < 2 || limit > 4)
      throw Error("실험 원칙은 2~4개입니다.")
    const text = contextText(context)
    const cues = [
      [/국수|면|파스타/, "곡선 그릇"],
      [/라떼|에이드|스무디/, "층 흐름"],
      [/페이스트리|크루아상|파이/, "결 겹"],
      [/덮밥|떡볶이|비빔밥/, "원형 리듬"],
      [/할인|특가|행사/, "가격 대비"],
      [/여백|담백|미니멀/, "정갈 단일"],
    ]
      .filter(([match]) => match.test(text))
      .map(([, words]) => words)
      .join(" ")
    const ranked = reviewed
      .filter((c) => c.visual === "축소본 확인")
      .map((card) => ({
        card,
        score: card.when
          .split("|")
          .reduce(
            (n, key) =>
              n +
              (text.includes(key) ? key.length : cues.includes(key) ? 0.5 : 0),
            0,
          ),
      }))
      .sort((a, b) => b.score - a.score)
    const result = []
    for (const { card, score } of ranked) {
      if (
        !score &&
        !["REF-122", "REF-147", "REF-205", "REF-143"].includes(card.id)
      )
        continue
      result.push({
        id: card.id,
        summary: card.principle + " / 주의: " + card.avoid,
        evidenceReferenceIds: [card.id],
      })
      if (result.length === limit) break
    }
    return result
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 3)
    throw Error("선택할 디자인 원칙은 1~3개여야 합니다.")

  const text = contextText(context)
  const tags = new Set(generalTags)
  for (const { tag, pattern } of keywordTags) {
    if (pattern.test(text)) tags.add(tag)
  }
  const requiredInfo = Array.isArray(context?.requiredInfo)
    ? context.requiredInfo.filter((item) => typeof item === "string").length
    : Array.isArray(context?.displayCopy)
      ? context.displayCopy.filter((item) => typeof item === "string").length
      : 0
  if (requiredInfo > 3) tags.add("information-dense")

  const ranked = principles
    .map((principle) => {
      const relevance = principle.tags.reduce(
        (score, tag) => score + (tags.has(tag) ? 1 : 0),
        0,
      )
      const seasonalBoost =
        tags.has("seasonal") && principle.tags.includes("seasonal") ? 2 : 0
      return { ...principle, relevance: relevance + seasonalBoost }
    })
    .filter(({ relevance }) => relevance > 0)
    .sort((a, b) => b.relevance - a.relevance || a.id.localeCompare(b.id))
    .slice(0, limit)

  return ranked.map(({ id, summary, evidenceReferenceIds }) => ({
    id,
    summary,
    evidenceReferenceIds,
  }))
}

export const referenceKnowledge = principles
