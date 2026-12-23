import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { referenceKnowledge, selectReferencePrinciples } from "./referenceKnowledge.mjs"

const review = JSON.parse(
  readFileSync(
    new URL("../../../reference/phase6-visual-review.json", import.meta.url),
    "utf8",
  ),
)

test("selects only a small, relevant subset for a cafe launch brief", () => {
  const selected = selectReferencePrinciples({
    businessType: "cafe",
    product: "딸기라떼",
    purpose: "신메뉴 출시",
    storeMood: "프리미엄하고 차분한 분위기",
  })

  assert.ok(selected.length <= 3)
  assert.ok(selected.some(({ id }) => id === "product-led-composition"))
  assert.ok(selected.every(({ evidenceReferenceIds }) => evidenceReferenceIds.length > 0))
  assert.ok(selected.every((item) => !("sourceUrl" in item)))
})

test("a seasonal bakery reservation selects seasonal and product-photo principles", () => {
  const selected = selectReferencePrinciples({
    businessType: "베이커리",
    product: "딸기 케이크",
    purpose: "겨울 시즌 예약 안내",
  })
  const ids = selected.map(({ id }) => id)

  assert.ok(ids.includes("purposeful-seasonal-graphics"))
  assert.ok(ids.includes("food-texture-through-light"))
})

test("location, mood, and many required strings affect principle selection", () => {
  const selected = selectReferencePrinciples({
    businessType: "restaurant",
    product: "김치찌개",
    purpose: "대표 메뉴",
    storeMood: "빈티지",
    displayLocation: "매장 입구",
    requiredInfo: ["메뉴명", "가격", "운영 시간", "매장 주소"],
  })

  assert.ok(
    selected.some(({ id }) => id === "type-hierarchy-before-decoration"),
  )
})

test("selection limit is bounded and invalid limits fail explicitly", () => {
  assert.equal(selectReferencePrinciples({ purpose: "가격 안내" }, 1).length, 1)
  assert.throws(() => selectReferencePrinciples({}, 4), /1~3개/)
  assert.equal(referenceKnowledge.length, 6)
})

test("visual review data records only loaded images and matches runtime principles", () => {
  const reviewed = new Set(review.reviewedReferenceIds)
  const unavailable = new Set(review.unavailableReferenceIds.map(({ id }) => id))

  assert.equal(review.summary.visuallyLoadedAndReviewed, 44)
  assert.equal(review.summary.unavailableAndNotAnalyzed, 4)
  assert.equal(reviewed.size, 44)
  assert.equal(unavailable.size, 4)
  assert.equal([...reviewed].some((id) => unavailable.has(id)), false)
  assert.deepEqual(
    review.designPrinciples.sort((a, b) => a.id.localeCompare(b.id)),
    referenceKnowledge.slice().sort((a, b) => a.id.localeCompare(b.id)),
  )
  assert.equal(review.rights.sourceImagesUploaded, false)
  assert.equal(review.rights.commercialReuseStatus, "unverified; do not reuse source images")
})
