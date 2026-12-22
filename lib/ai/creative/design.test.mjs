import test from "node:test"
import assert from "node:assert/strict"
import { design, review } from "./design.js"
const title = { id: "title", role: "title", text: "제철 샐러드" }
const photo = { id: "A", role: "food", ratio: 1 }
const base = { goals: ["신메뉴"], memo: "", blocks: [title], photos: [] }
const run = (extra = {}) => design({ ...base, ...extra })
test("distinct profiles", () =>
  assert.equal(new Set(run().candidates.map((c) => c.profile.id)).size, 3))
test("repeatability", () => assert.deepEqual(run(), run()))
test("reject hero without photo", () =>
  assert.ok(run().rejected.some((c) => c.id === "hero")))
test("hero for launch", () =>
  assert.equal(run({ photos: [photo] }).candidates[0].profile.id, "hero"))
test("pair layout", () =>
  assert.equal(
    run({
      goals: ["비교"],
      photos: [photo, { ...photo, id: "B" }],
    }).pages[0].at(-1).x,
    306,
  ))
test("logo reserved", () =>
  assert.deepEqual(
    run({ photos: [{ ...photo, role: "logo" }] }).quality.errors,
    [],
  ))
test("reference excluded", () =>
  assert.equal(
    run({ photos: [{ ...photo, role: "reference" }] }).pages[0].length,
    1,
  ))
test("price requires subject", () =>
  assert.ok(
    run({
      blocks: [{ ...title, role: "price", text: "500원" }],
    }).quality.errors.includes("가격 대상 확인"),
  ))
test("many rows", () =>
  assert.ok(
    run({
      blocks: Array.from({ length: 50 }, (_, id) => ({
        ...title,
        id: String(id),
      })),
    }).pages.length > 1,
  ))
test("split Unicode", () =>
  assert.deepEqual(
    run({ blocks: [{ ...title, text: "🍅\n".repeat(300) }] }).quality.errors,
    [],
  ))
test("ratio", () =>
  assert.ok(
    run({ photos: [{ ...photo, ratio: 0 }] }).quality.errors.includes(
      "이미지 비율",
    ),
  ))
test("small print", () =>
  assert.ok(run({ widthMm: 10 }).quality.errors.includes("작은 글자")))
test("warm preserves photo", () =>
  assert.deepEqual(
    run({ photos: [photo], warm: true }).pages,
    run({ photos: [photo] }).pages,
  ))
test("contrast", () =>
  assert.ok(
    review(base, run().pages, "#ffffff", "#eeeeee").errors.includes(
      "대비 부족",
    ),
  ))
test("collision", () => {
  const b = run().pages[0][0]
  assert.ok(
    review(base, [[b, b]], "#ffffff", "#111111").errors.includes(
      "보호 영역 겹침",
    ),
  )
})
test("source mismatch", () =>
  assert.ok(review(base, [], "#ffffff", "#111111").errors.length))
test("larger photo", () =>
  assert.ok(
    run({ photos: [photo], large: true }).pages[0][0].h >
      run({ photos: [photo] }).pages[0][0].h,
  ))
