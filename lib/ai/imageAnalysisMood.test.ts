import { deepStrictEqual, doesNotMatch, match, ok, strictEqual, throws } from "node:assert/strict"
import { test } from "node:test"
import { designMoods } from "../../templates/designMoodPalettes"
import { templateCategories, templateCategoryFilters } from "../../templates/templateCategories"
import { buildImagePrompt } from "./buildImagePrompt"
import {
  automaticMoodOptions, defaultMoodSelection, finishImageAnalysis, invalidateAnalysisOnPhotoChange,
  selectImageAnalysis, selectManualMood, startImageAnalysis, validateMoodRecommendation,
} from "./imageAnalysisMood"

const request = { productPhotoId: "original-photo-v1", requestId: "request-1" }
const recommendation = { moodId: "dark", paletteIndex: 1 } as const
const pending = startImageAnalysis(selectImageAnalysis(), request.productPhotoId, request.requestId)
const ready = finishImageAnalysis(pending, request, { ok: true, recommendation })
const base = { templateId: "promotion-top", purpose: "from-description" } as const
const analyzed = { ...base, moodId: "image-analysis", productPhotoId: request.productPhotoId }

test("category order preserves the distinction between filters and assignable categories", () => {
  deepStrictEqual(templateCategoryFilters.map(({ id, label }) => [id, label]), [
    ["all", "전체"], ["promotion", "할인&이벤트"], ["menu", "메뉴"],
    ["notice", "공지&주의"], ["store-news", "매장 소식&안내"], ["seasonal", "세트&시즌"],
  ])
  deepStrictEqual(templateCategories, templateCategoryFilters.slice(1))
})

test("candidate palettes match the PPT, in background/main/accent order", () => {
  deepStrictEqual(Object.keys(designMoods), ["modern", "maximal", "natural", "retro", "dark", "fresh"])
  deepStrictEqual(Object.values(designMoods).map(({ label }) => label), [
    "깔끔하고 정갈한", "화려하고 강렬한", "따뜻하고 정겨운", "레트로·빈티지스러운",
    "프리미엄 느낌의 고급스러움", "상큼하고 톡톡 튀는",
  ])
  const actual = Object.values(designMoods).flatMap(({ palettes }) => palettes.map(({ background, main, accent }) => {
    for (const color of [background, main, accent]) match(color, /^#[0-9A-F]{6}$/)
    return [background, main, accent].join(" ")
  }))
  deepStrictEqual(actual, [
    "#65615B #E7E0D4 #A89878", "#F7F5F0 #202320 #B7ADA0", "#F2EFE6 #77866B #262722",
    "#F26722 #FFF4D8 #D9F24B", "#8E1713 #F2C6B3 #FFFFFF", "#F05A24 #D9F24B #3D7BE0",
    "#E7D6C2 #7A5338 #F5EBDD", "#65432F #F3E5CF #C58D55", "#F5EBDD #543C35 #A96F54",
    "#E8D3A5 #A72E26 #638F7C", "#9F2922 #F0D8AA #34251F", "#658B98 #EAD9AF #B43B32",
    "#0A0A0A #F3EBDD #C9A46A", "#08090B #F5F3ED #777B80", "#17100E #F2E5D7 #742E42",
    "#41C7D7 #E8F56A #FF7461", "#D8F3E5 #A8D531 #1968D2", "#FFD6BD #FF6650 #258DD9",
  ])
})

test("auto starts without an analysis request, even with a product photo", () => {
  deepStrictEqual(defaultMoodSelection, { mode: "auto" })
  strictEqual(automaticMoodOptions.auto, "자동 선택")
  strictEqual(automaticMoodOptions["image-analysis"], "이미지 분석")
  strictEqual(startImageAnalysis(defaultMoodSelection, request.productPhotoId, request.requestId), defaultMoodSelection)
  const prompt = buildImagePrompt({ ...base, moodId: "auto", paletteIndex: 0, paletteSource: "design-candidate" })
  match(prompt, /Natural, neutral styling/)
  match(prompt, /#E8E5DF and #FFFFFF/)
})

test("analysis without the current product photo or completed result is explicit", () => {
  throws(() => startImageAnalysis(selectImageAnalysis(), undefined, request.requestId), /original product photo/)
  throws(() => buildImagePrompt({ ...analyzed, productPhotoId: undefined, hasPosterReferenceImage: true }), /original product photo/)
  for (const moodSelection of [undefined, selectImageAnalysis(), pending]) {
    throws(() => buildImagePrompt({ ...analyzed, moodSelection }), /completed result/)
  }
})

test("analysis validates provider output and resolves the candidate palette", () => {
  for (const value of [null, { ...recommendation, moodId: "auto" }, { ...recommendation, moodId: "image-analysis" },
    { ...recommendation, moodId: "__proto__" }, { ...recommendation, paletteIndex: 3 }, { ...recommendation, paletteIndex: "1" },
    { ...recommendation, paletteIndex: 0.5 }]) {
    throws(() => validateMoodRecommendation(value), /Invalid mood recommendation/)
  }
  const prompt = buildImagePrompt({ ...analyzed, moodSelection: ready, paletteIndex: 0 })
  match(prompt, /Refined, low-key premium photography/)
  match(prompt, /#08090B and #777B80/)
  match(prompt, /Palette variation: Use a monochrome treatment with restrained metallic surfaces/)
  doesNotMatch(prompt, /#F5F3ED/)
})

test("photo changes and a new request invalidate earlier results", () => {
  const nextPhoto = "original-photo-v2"
  deepStrictEqual(invalidateAnalysisOnPhotoChange(ready, nextPhoto), selectImageAnalysis())
  throws(() => buildImagePrompt({ ...analyzed, productPhotoId: nextPhoto, moodSelection: ready }), /current product photo/)
  const nextPending = startImageAnalysis(pending, nextPhoto, "request-2")
  strictEqual(finishImageAnalysis(nextPending, request, { ok: true, recommendation }), nextPending)
  const retry = startImageAnalysis(pending, request.productPhotoId, "request-2")
  strictEqual(finishImageAnalysis(retry, request, { ok: true, recommendation }), retry)
})

test("failed or invalid analysis has no usable result and can return to auto", () => {
  for (const outcome of [{ ok: false }, { ok: true, recommendation: { moodId: "modern", paletteIndex: 3 } }] as const) {
    const failed = finishImageAnalysis(pending, request, outcome)
    deepStrictEqual(failed, { mode: "image-analysis", analysis: { status: "failed", request } })
    throws(() => buildImagePrompt({ ...analyzed, moodSelection: failed }), /completed result/)
    const auto = { ...base, moodId: defaultMoodSelection.mode }
    match(buildImagePrompt(auto), /Natural, neutral styling/)
  }
})

test("manual override survives a late response and uses selected candidate colors when requested", () => {
  const manual = selectManualMood({ moodId: "fresh", paletteIndex: 2 })
  ok(manual.mode === "manual")
  strictEqual(invalidateAnalysisOnPhotoChange(manual, "new-photo"), manual)
  strictEqual(finishImageAnalysis(manual, request, { ok: true, recommendation }), manual)
  const prompt = buildImagePrompt({
    ...base, ...manual.recommendation, paletteSource: "design-candidate",
    purpose: "reference-product", hasReferenceImage: true,
  })
  match(prompt, /Bright, playful pop imagery/)
  match(prompt, /#FFD6BD and #258DD9/)
  doesNotMatch(prompt, /#FF6650/)
  match(prompt, /source product's shape, original colors, quantity, materials, packaging, and existing labels before applying any mood/)
  match(prompt, /1\.01:1 width to height/)
})
