import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"

export const rubric = [
  { id: "composition", max: 25 },
  { id: "typography", max: 20 },
  { id: "product", max: 20 },
  { id: "palette", max: 15 },
  { id: "advertisingClarity", max: 10 },
  { id: "originality", max: 10 },
]

export function createReviewQueue(catalog) {
  if (!Array.isArray(catalog?.references))
    throw Error("references 배열이 필요합니다.")
  const seen = new Set()
  return catalog.references
    .filter((reference) => reference.previous_shortlist === true)
    .map((reference) => {
      if (!reference.id || seen.has(reference.id))
        throw Error("레퍼런스 ID가 없거나 중복되었습니다.")
      seen.add(reference.id)
      return {
        id: reference.id,
        category: reference.category,
        title: reference.title,
        imageVerified: false,
        origin: "unverified",
        score: null,
        grade: null,
        visualReviewStatus: "pending",
        criteria: Object.fromEntries(
          rubric.map(({ id, max }) => [id, { max, score: null, evidence: "" }]),
        ),
        principles: [],
        principlesEligible: false,
        directImageUseApproved: false,
        commercialReuseApproved: false,
      }
    })
}

export function evaluateReference(review) {
  if (
    review?.imageVerified !== true ||
    review.origin !== "external" ||
    !review.criteria
  )
    return {
      visualReviewStatus: "pending",
      score: null,
      grade: null,
      principlesEligible: false,
    }

  const scores = rubric.map(({ id, max }) => {
    const item = review.criteria[id]
    if (
      !item ||
      !Number.isInteger(item.score) ||
      item.score < 0 ||
      item.score > max ||
      typeof item.evidence !== "string" ||
      !item.evidence.trim()
    )
      throw Error("시각 근거와 배점 범위를 확인하세요.")
    return item.score
  })
  const score = scores.reduce((sum, value) => sum + value, 0)
  const grade = score >= 90 ? "S" : score >= 80 ? "A" : score >= 70 ? "B" : "C"
  const principlesEligible =
    score >= 80 &&
    Array.isArray(review.principles) &&
    review.principles.some((principle) => typeof principle === "string" && principle.trim())

  return {
    visualReviewStatus: "reviewed",
    score,
    grade,
    principlesEligible,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2]
  if (!file) throw Error("레퍼런스 카탈로그 JSON 경로가 필요합니다.")
  const catalog = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""))
  console.log(
    JSON.stringify(
      { total: catalog.references.length, queue: createReviewQueue(catalog) },
      null,
      2,
    ),
  )
}
