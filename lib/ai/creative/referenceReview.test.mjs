import test from "node:test"
import assert from "node:assert/strict"
import { createReviewQueue, evaluateReference, rubric } from "./referenceReview.mjs"

test("shortlist sheets stay pending without image or URL-based scoring", () => {
  const catalog = {
    references: [
      {
        id: "REF-001",
        previous_shortlist: true,
        preview_url: "https://example.test/image.png",
      },
      { id: "REF-002", previous_shortlist: false },
    ],
  }
  const [sheet] = createReviewQueue(catalog)
  assert.equal(rubric.reduce((sum, item) => sum + item.max, 0), 100)
  assert.equal(sheet.visualReviewStatus, "pending")
  assert.equal(sheet.score, null)
  assert.equal(sheet.criteria.composition.score, null)
  assert.equal("preview_url" in sheet, false)
  assert.equal(sheet.directImageUseApproved, false)
})

test("unverified origin or image cannot be scored", () => {
  const result = evaluateReference({
    imageVerified: true,
    origin: "unverified",
    criteria: {},
  })
  assert.deepEqual(result, {
    visualReviewStatus: "pending",
    score: null,
    grade: null,
    principlesEligible: false,
  })
})

test("only evidence-backed S/A reviews can contribute principles", () => {
  const makeReview = (total, principles) => {
    let remaining = total
    const criteria = Object.fromEntries(
      rubric.map(({ id, max }, index) => {
        const score = Math.min(max, remaining)
        remaining -= score
        return [id, { score, evidence: `visible detail ${index + 1}` }]
      }),
    )
    return { imageVerified: true, origin: "external", criteria, principles }
  }
  assert.deepEqual(evaluateReference(makeReview(85, ["product-led hierarchy"])), {
    visualReviewStatus: "reviewed",
    score: 85,
    grade: "A",
    principlesEligible: true,
  })
  assert.equal(
    evaluateReference(makeReview(75, ["product-led hierarchy"]))
      .principlesEligible,
    false,
  )
})

test("reviewed scores require a note for every criterion", () => {
  const criteria = Object.fromEntries(
    rubric.map(({ id, max }) => [id, { score: 0, evidence: "" }]),
  )
  assert.throws(
    () => evaluateReference({ imageVerified: true, origin: "external", criteria }),
    /시각 근거/,
  )
})
