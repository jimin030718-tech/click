import { createTransport, ensure } from "../transport.mjs"
import { unsupportedClaims } from "../facts.mjs"
import {
  referenceKnowledge,
  selectReferencePrinciples,
} from "../referenceKnowledge.mjs"

export const phase5Briefs = [
  {
    id: "latte-premium",
    businessType: "cafe",
    product: "딸기라떼",
    price: "6,500원",
    purpose: "신메뉴 출시 광고",
    displayCopy: ["딸기라떼", "6,500원"],
    confirmedDetails: [],
    directionGoal:
      "Premium cafe brand campaign with refined type, considered food photography, restrained graphics, and precise editorial spacing.",
    synthetic: true,
  },
  {
    id: "latte-graphic",
    businessType: "cafe",
    product: "딸기라떼",
    price: "6,500원",
    purpose: "신메뉴 출시 광고",
    displayCopy: ["딸기라떼", "6,500원"],
    confirmedDetails: [],
    directionGoal:
      "A contemporary original graphic campaign where expressive Hangul and the product shape interact without obscuring essential information.",
    synthetic: true,
  },
  {
    id: "latte-lettering",
    businessType: "cafe",
    product: "딸기라떼",
    price: "6,500원",
    purpose: "신메뉴 출시 광고",
    displayCopy: ["딸기라떼", "6,500원"],
    confirmedDetails: [],
    directionGoal:
      "A distinctive custom-lettering campaign using a suitable brush, handwritten, or display-lettering approach and a non-template composition.",
    synthetic: true,
  },
  {
    id: "bakery-croissant",
    businessType: "bakery",
    product: "플레인 크루아상",
    price: "4,800원",
    purpose: "베이커리 메뉴 광고",
    displayCopy: ["플레인 크루아상", "4,800원"],
    confirmedDetails: ["속재료 없음", "토핑 없음"],
    directionGoal:
      "A bakery menu campaign with an appetizing but accurate pastry presentation and a clear, distinctive typographic hierarchy.",
    synthetic: true,
  },
  {
    id: "restaurant-burger",
    businessType: "restaurant",
    product: "소고기 치즈버거",
    price: "9,800원",
    purpose: "외식업 대표 메뉴 광고",
    displayCopy: ["소고기 치즈버거", "9,800원"],
    confirmedDetails: [
      "소고기 패티",
      "치즈",
      "양상추",
      "토마토",
      "참깨 번",
    ],
    directionGoal:
      "A restaurant signature-menu campaign with a strong food photograph and a layout tailored to the burger rather than a repeated poster template.",
    synthetic: true,
  },
]

const directionFields = [
  "audienceHypothesis",
  "concept",
  "photography",
  "typography",
  "composition",
  "paletteAndTexture",
  "graphicTreatment",
  "visualHierarchy",
  "imagePrompt",
]

export function artDirectionSchemaFor(briefs = phase5Briefs) {
  const properties = {
    id: {
      type: "string",
      enum: briefs.map(({ id }) => id),
    },
    ...Object.fromEntries(
      directionFields.map((field) => [field, { type: "string" }]),
    ),
  }
  const directionSchema = {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  }
  return {
    type: "object",
    properties: {
      directions: {
        type: "array",
        items: directionSchema,
      },
    },
    required: ["directions"],
    additionalProperties: false,
  }
}

export const artDirectionSchema = artDirectionSchemaFor()

export function validateCampaignBriefs(briefs) {
  if (!Array.isArray(briefs) || !briefs.length || briefs.length > 10)
    return ["캠페인은 1~10개여야 합니다."]
  const ids = new Set()
  const errors = []
  for (const brief of briefs) {
    if (
      !brief ||
      typeof brief.id !== "string" ||
      !/^[a-z0-9][a-z0-9-]{1,39}$/.test(brief.id) ||
      ids.has(brief.id)
    ) {
      errors.push("캠페인 ID가 없거나 중복되었습니다.")
      continue
    }
    ids.add(brief.id)
    const optionalContextFields = [
      "audienceHypothesis",
      "storeMood",
      "designRequirements",
      "displayLocation",
    ]
    if (
      !["bakery", "cafe", "restaurant"].includes(brief.businessType) ||
      typeof brief.product !== "string" ||
      !brief.product.trim() ||
      brief.product.length > 80 ||
      typeof brief.price !== "string" ||
      !brief.price.trim() ||
      brief.price.length > 24 ||
      typeof brief.purpose !== "string" ||
      !brief.purpose.trim() ||
      brief.purpose.length > 160 ||
      typeof brief.directionGoal !== "string" ||
      !brief.directionGoal.trim() ||
      brief.directionGoal.length > 600 ||
      typeof brief.synthetic !== "boolean" ||
      !Array.isArray(brief.confirmedDetails) ||
      brief.confirmedDetails.length > 8 ||
      !brief.confirmedDetails.every(
        (detail) =>
          typeof detail === "string" && detail.trim() && detail.length <= 120,
      ) ||
      optionalContextFields.some(
        (field) =>
          brief[field] !== undefined &&
          (typeof brief[field] !== "string" ||
            brief[field].length > 300),
      ) ||
      (brief.requiredInfo !== undefined &&
        (!Array.isArray(brief.requiredInfo) ||
          brief.requiredInfo.length > 8 ||
          !brief.requiredInfo.every(
            (item) =>
              typeof item === "string" && item.trim() && item.length <= 40,
          ))) ||
      !Array.isArray(brief.displayCopy) ||
      brief.displayCopy.length < 2 ||
      brief.displayCopy.length > 4 ||
      !brief.displayCopy.includes(brief.product) ||
      !brief.displayCopy.includes(brief.price) ||
      new Set(brief.displayCopy).size !== brief.displayCopy.length ||
      !brief.displayCopy.every(
        (text) =>
          typeof text === "string" && text.trim() && text.length <= 40,
      )
    ) {
      errors.push(`${brief.id}의 캠페인 사실을 확인하세요.`)
    }
  }
  return errors
}

export const artDirectorSystem = [
  "Act as a senior food-advertising art director and graphic designer.",
  "Plan one complete, original poster direction for every supplied campaign brief.",
  "Treat audienceHypothesis as a design assumption, never as a verified customer fact.",
  "Keep product name, price, purpose, and confirmedDetails factual; do not invent ingredients, recipe, taste, origin, discounts, dates, awards, or store/brand identity.",
  "The only text to render is the exact displayCopy supplied for that campaign, each string once. Do not invent English labels, slogans, numbers, badges, or logos.",
  "Use the supplied directionGoal as an intent, not a fixed template. Avoid defaulting every design to a centered title, centered product, boxed price, beige background, or the same product scale.",
  "Make typography, photography, composition, palette, texture, and graphic treatment work as one coherent concept. Preserve legible pricing and a strong product focal point; overlap is allowed only when it remains intentional and readable.",
  "Design the whole finished vertical 5:7 poster, including its type and graphics. Do not ask for a text-free plate or reserved blank center.",
  "Use the abstract design principles supplied in the request, but do not copy any specific reference artwork. No reference images are supplied or uploaded.",
  "Write imagePrompt as concise visual instructions for Nano Banana 3. It must not introduce facts beyond the brief and must not add text beyond displayCopy.",
  "Return only the requested JSON object.",
].join(" ")

export const referencePrinciples = referenceKnowledge.map(
  ({ summary }) => summary,
)

export function directorRequest(briefs = phase5Briefs) {
  const errors = validateCampaignBriefs(briefs)
  ensure(errors.length === 0, "캠페인 입력 오류: " + errors.join(" "))
  return {
    system: artDirectorSystem,
    input: JSON.stringify({
      campaigns: briefs.map((brief) => ({
        ...brief,
        selectedDesignPrinciples: selectReferencePrinciples(brief),
      })),
    }),
  }
}

export function parseArtDirectionText(text) {
  ensure(typeof text === "string" && text.trim(), "Helium 텍스트 기획이 비어 있습니다.")
  const json = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
  return JSON.parse(json)
}

export function validateArtDirections(value, briefs = phase5Briefs) {
  const errors = []
  if (!value || typeof value !== "object" || !Array.isArray(value.directions)) {
    return ["directions 배열이 없습니다."]
  }
  if (value.directions.length !== briefs.length) {
    errors.push(`기획 개수가 맞지 않습니다: ${value.directions.length}/${briefs.length}`)
  }
  const expected = new Set(briefs.map(({ id }) => id))
  const seen = new Set()
  const allowedFields = new Set(["id", ...directionFields])
  for (const direction of value.directions) {
    if (!direction || typeof direction !== "object") {
      errors.push("기획 항목 형식이 올바르지 않습니다.")
      continue
    }
    if (!expected.has(direction.id) || seen.has(direction.id)) {
      errors.push("캠페인 ID가 없거나 중복되었습니다.")
      continue
    }
    seen.add(direction.id)
    if (Object.keys(direction).some((field) => !allowedFields.has(field))) {
      errors.push(`${direction.id}에 허용되지 않은 기획 필드가 있습니다.`)
    }
    const brief = briefs.find(({ id }) => id === direction.id)
    const sources = new Map([
      ["product", brief.product],
      ["price", brief.price],
      ["purpose", brief.purpose],
      ...brief.confirmedDetails.map((detail, index) => [
        `confirmed-${index}`,
        detail,
      ]),
    ])
    const unsupported = ["concept","photography","imagePrompt"].flatMap(field =>
      unsupportedClaims(String(direction[field] ?? ""), sources).map(issue=>field+" · "+issue))
    if (unsupported.length) {
      errors.push(
        `${direction.id}에 확인되지 않은 상품 표현이 있습니다: ${unsupported.join(", ")}`,
      )
    }
    for (const field of directionFields) {
      const text = direction[field]
      if (typeof text !== "string" || !text.trim() || text.length > 1800) {
        errors.push(`${direction.id}의 ${field}가 비어 있거나 너무 깁니다.`)
      }
    }
  }
  for (const id of expected) {
    if (!seen.has(id)) errors.push(`기획에서 ${id}가 누락되었습니다.`)
  }
  return errors
}

export async function planPhase5(
  config,
  {
    strategy = "schema",
    send = fetch,
    usage = {},
    briefs = phase5Briefs,
    onPlan = () => {},
    onRaw,
  } = {},
) {
  ensure(
    config.provider === "fal-openrouter" &&
      config.model === "google/gemini-helium" &&
      config.fal &&
      config.llmLimit >= 1,
    "fal Helium 1회 기획 설정을 확인하세요.",
  )
  ensure(
    strategy === "schema" || strategy === "text",
    "기획 방식은 schema 또는 text여야 합니다.",
  )
  Object.assign(usage, { llmCalls: 0, imageCalls: 0, layerCalls: 0 })
  const { system, input } = directorRequest(briefs)
  const schema = artDirectionSchemaFor(briefs)
  const io = createTransport(config, send)
  const plan =
    strategy === "schema"
      ? await io.plan(system, input, schema, usage, onRaw)
      : parseArtDirectionText(
          await io.generateText(system, input, usage, {
            maxTokens: 4096,
            stage: "helium-art-direction-text",
          }),
        )
  const errors = validateArtDirections(plan, briefs)
  onPlan({ plan, errors, strategy })
  ensure(
    errors.length === 0,
    "Helium 기획 검증 실패: " + errors.join(" "),
  )
  return { system, input, plan, strategy, usage }
}

export function createImageCampaign(
  brief,
  direction,
  briefs = phase5Briefs,
) {
  const canonicalBrief = briefs.find(({ id }) => id === brief?.id)
  ensure(
    canonicalBrief === brief &&
      direction?.id === brief.id,
    "캠페인과 아트디렉션 ID가 일치하지 않습니다.",
  )
  const errors = validateArtDirections(
    { directions: [direction] },
    [brief],
  )
  ensure(errors.length === 0, "기획 검증 실패: " + errors.join(" "))
  return {
    ...brief,
    direction: direction.imagePrompt,
    artDirection: direction,
  }
}
