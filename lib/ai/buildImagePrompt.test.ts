import { deepStrictEqual, doesNotMatch, match, ok, strictEqual, throws } from "node:assert/strict"
import { test } from "node:test"
import { getImagePromptProfile } from "../../templates/imagePromptProfiles"
import { posters, type LayoutKind } from "../posters"
import { moodPresets } from "../styles"
import { buildImagePrompt, type BuildImagePromptInput } from "./buildImagePrompt"
import { moodPrompts } from "./moodPrompts"
import { designMoods } from "../../templates/designMoodPalettes"
import { figmaPhotoMoods } from "./teamPromptAdaptations"

const base = { templateId: "promotion-top", moodId: "modern", purpose: "from-description" } as const

test("covers all 20 catalog templates and all 7 mood presets", () => {
  strictEqual(new Set(posters.map(({ id }) => id)).size, 20)
  deepStrictEqual(Object.keys(moodPrompts).sort(), moodPresets.map(({ id }) => id).sort())
  strictEqual(moodPresets.length, 7)
  for (const { id } of posters) ok(getImagePromptProfile(id), id)
})

for (const { id: templateId } of posters) {
  for (const { id: moodId } of moodPresets) {
    test(`${templateId} with ${moodId}`, () => {
      const profile = getImagePromptProfile(templateId)
      ok(profile)
      const prompt = buildImagePrompt({ ...base, templateId, moodId })
      for (const direction of [profile.slots[0], ...Object.values(profile.themeDirection), ...Object.values(moodPrompts[moodId])]) {
        ok(prompt.includes(direction), direction)
      }
      match(prompt, /without panels, collages, poster layout/)
    })
  }
}

const expectedSlots: Record<LayoutKind, RegExp[]> = {
  top: [/nearly square image slot/],
  bottom: [/left slot.*tall portrait.*right edge/, /right slot.*tall portrait.*left edge/],
  middle: [/upper slot.*landscape.*lower edge/, /lower slot.*landscape.*upper edge/],
  image: [/circular crop.*centered.*clearance/],
}

test("each layout exposes only its real slots, with independent cropping for each slot", () => {
  for (const { id: templateId, layout } of posters) {
    const slots = expectedSlots[layout]
    strictEqual(getImagePromptProfile(templateId)?.slots.length, slots.length)
    for (const [imageSlotIndex, direction] of slots.entries()) {
      const prompt = buildImagePrompt({ ...base, templateId, imageSlotIndex })
      match(prompt, direction)
      const otherSlot = slots[1 - imageSlotIndex]
      if (otherSlot) doesNotMatch(prompt, otherSlot)
    }
  }
})

test("palette cues use scene colors from every real palette and skip the text color", () => {
  for (const { id: moodId, palettes } of moodPresets) {
    for (const [paletteIndex, [background, ink, accent]] of palettes.entries()) {
      const prompt = buildImagePrompt({ ...base, moodId, paletteIndex })
      ok(prompt.includes(`${background} and ${accent}`))
      ok(!prompt.includes(ink))
    }
  }
  doesNotMatch(buildImagePrompt(base), /Optional scene colors/)
})

test("invalid or missing IDs and purposes report the offending field", () => {
  for (const templateId of ["", "   ", "promotion-side", "constructor"]) {
    throws(() => buildImagePrompt({ ...base, templateId }), /Unknown templateId/)
  }
  for (const moodId of ["", "   ", "vintage", "__proto__"]) {
    throws(() => buildImagePrompt({ ...base, moodId }), /Unknown moodId/)
  }
  throws(() => buildImagePrompt({ ...base, purpose: undefined } as unknown as BuildImagePromptInput), /Unknown purpose/)
})

test("rejects non-integer and out-of-range palette and slot indices", () => {
  for (const index of [-1, 0.5, 3, Infinity, NaN]) {
    throws(() => buildImagePrompt({ ...base, paletteIndex: index }), /Invalid paletteIndex/)
    throws(() => buildImagePrompt({ ...base, imageSlotIndex: index }), /Invalid imageSlotIndex/)
  }
  throws(() => buildImagePrompt({ ...base, imageSlotIndex: 1 }), /expected 0 to 0/)
  throws(() => buildImagePrompt({ ...base, templateId: "music-middle", imageSlotIndex: 2 }), /expected 0 to 1/)
})

test("reference product mode preserves packaging and printed branding and requires a reference", () => {
  const prompt = buildImagePrompt({ ...base, purpose: "reference-product", hasReferenceImage: true })
  match(prompt, /original product identity, silhouette, proportions, packaging design/)
  match(prompt, /Keep all existing brand marks and printed labels consistent with the source/)
  match(prompt, /Do not generate advertising slogans, extra typography, watermarks/)
  match(prompt, /Small improvements to lighting, color balance, clarity, and reflections are allowed/)
  doesNotMatch(prompt, /Default subject/)
  for (const hasReferenceImage of [undefined, false]) {
    const input = { ...base, purpose: "reference-product", hasReferenceImage } as unknown as BuildImagePromptInput
    throws(() => buildImagePrompt(input), /hasReferenceImage must be true/)
  }
  throws(() => buildImagePrompt({ ...base, hasReferenceImage: true } as unknown as BuildImagePromptInput), /hasReferenceImage is only supported/)
})

test("the supplied subject takes priority and keeps Korean and interior line breaks", () => {
  const imageDescription = "제주 말차 크림 라떼\r\n투명한 컵에 담긴 음료"
  const extraKeyword = "자연광\n차분한 색감"
  const input = { ...base, imageDescription: `  ${imageDescription}  `, extraKeyword }
  const prompt = buildImagePrompt(input)
  ok(prompt.includes(JSON.stringify(imageDescription)))
  ok(prompt.includes(`Additional visual keywords: ${JSON.stringify(extraKeyword)}`))
  match(prompt, /priority over template styling/)
  doesNotMatch(prompt, /Preserve the original product|Default subject/)
  strictEqual(buildImagePrompt(input), prompt)
})

test("blank optional fields are omitted and the first slot is the default", () => {
  const input = { ...base, templateId: "community-bottom" }
  const prompt = buildImagePrompt(input)
  match(prompt, /Default subject: A shared neighborhood activity/)
  strictEqual(buildImagePrompt({ ...input, imageSlotIndex: 0, imageDescription: "  ", extraKeyword: "\r\n " }), prompt)
})

test("background mode follows mood without adding a product, theme subject, or slot composition", () => {
  const prompt = buildImagePrompt({ ...base, purpose: "background", templateId: "bookstore-image", moodId: "maximal", paletteIndex: 0, imageDescription: "베이지 리넨" })
  match(prompt, /standalone background.*free of focal subjects, people, products, and props/)
  match(prompt, /베이지 리넨/)
  doesNotMatch(prompt, /circular crop|bookshop|Preserve the original product|focal area|subject's original colors/)
  throws(() => buildImagePrompt({ ...base, purpose: "background", imageSlotIndex: 0 }), /imageSlotIndex is only supported/)
})

test("all image purposes forbid new copy and watermarks", () => {
  const prompts = [
    buildImagePrompt(base),
    buildImagePrompt({ ...base, purpose: "reference-product", hasReferenceImage: true }),
    buildImagePrompt({ ...base, purpose: "background" }),
  ]
  for (const prompt of prompts) match(prompt, /advertising (?:copy|slogans).*watermarks/)
})

test("auto provides neutral styling without claiming image analysis", () => {
  const prompt = buildImagePrompt({ ...base, moodId: "auto" })
  match(prompt, /Natural, neutral styling/)
  doesNotMatch(prompt, /analy[sz]|extracted|supplied product reference/i)
})

test("descriptive fields reject embedded Data URLs", () => {
  throws(() => buildImagePrompt({ ...base, imageDescription: "상품\ndata:image/png;base64,AAAA" }), /imageDescription.*data URLs/)
  throws(() => buildImagePrompt({ ...base, extraKeyword: "data:image/svg+xml,%3Csvg%3E" }), /extraKeyword.*data URLs/)
  throws(() => buildImagePrompt({ ...base, imageDescription: "data:;base64,AAAA" }), /imageDescription.*data URLs/)
})

test("non-string descriptive fields report their field name", () => {
  for (const field of ["imageDescription", "extraKeyword"]) {
    for (const value of [42, null]) {
      const input = { ...base, [field]: value } as BuildImagePromptInput
      throws(() => buildImagePrompt(input), new RegExp(`${field} must be a string`))
    }
  }
})

test("commercial source variables are substituted exactly once with separate reference roles", () => {
  const input = { ...base, purpose: "reference-product", hasReferenceImage: true, imageDescription: "딸기 타르트 $&", paletteIndex: 0 } as const
  const prompt = buildImagePrompt(input)
  match(prompt, /authoritative reference/)
  match(prompt, /딸기 타르트 \$&/)
  match(prompt, /#F0EFEB and #CAD0CF/)
  doesNotMatch(prompt, /\{\{|\}\}|separate poster reference/)
  const withPoster = buildImagePrompt({ ...input, hasPosterReferenceImage: true })
  match(withPoster, /authoritative reference/)
  match(withPoster, /separate poster reference supplies visual direction/)
  match(withPoster, /Do not copy its subject, typography, branding, or layout/)
  throws(() => buildImagePrompt({ ...input, hasReferenceImage: false, hasPosterReferenceImage: true } as unknown as BuildImagePromptInput), /hasReferenceImage must be true/)
})

test("food restoration preserves ingredients and quantity within the chosen slot and mood", () => {
  const prompt = buildImagePrompt({ ...base, templateId: "music-bottom", imageSlotIndex: 1, moodId: "dark", purpose: "reference-product", hasReferenceImage: true, subjectKind: "food" })
  match(prompt, /actual ingredients, quantity, and natural colors/)
  match(prompt, /right slot as one tall portrait image/)
  match(prompt, /Refined, low-key premium photography/)
  doesNotMatch(prompt, /A4|French chic|left slot/)
  doesNotMatch(buildImagePrompt(base), /ingredients|appetizing/)
})

test("text-to-food uses optional visual details without inventing missing fields", () => {
  const prompt = buildImagePrompt({
    ...base,
    subjectKind: "food",
    imageDescription: "딸기 타르트",
    subjectDetails: { formAndQuantity: "두 조각", ingredients: "딸기", texture: " ", cameraAngle: "45도" },
  })
  // 경민님 원문(textToFoodOriginal) 빈칸 구조: 값이 있는 칸만, 사장님 글은 따옴표로
  match(prompt, /Food: "딸기 타르트"/)
  match(prompt, /Shape and quantity: "두 조각"/)
  match(prompt, /Ingredients: "딸기"/)
  match(prompt, /Camera angle: "45도"/)
  match(prompt, /Keep the specified ingredients, shape, and quantity, and do not add other ingredients or garnish/)
  match(prompt, /For the food itself, do not invent ingredients, quantities, toppings, or decorations that the user did not mention/)
  match(prompt, /Props: Only a few understated props/)
  doesNotMatch(prompt.split("Props:")[1].split("\n").slice(1).join("\n"), /props/i)
  doesNotMatch(prompt, /Default subject|Texture: "|Props: "|not specified/)
  match(buildImagePrompt(base), /Default subject:/)
})

test("validates size and type of optional inputs and rejects credential-shaped data", () => {
  throws(() => buildImagePrompt({ ...base, imageDescription: " ".repeat(1001) }), /imageDescription.*1000/)
  throws(() => buildImagePrompt({ ...base, extraKeyword: "a".repeat(301) }), /extraKeyword.*300/)
  throws(() => buildImagePrompt({ ...base, subjectDetails: { props: "a".repeat(241) } }), /subjectDetails.props.*240/)
  throws(() => buildImagePrompt({ ...base, subjectDetails: { props: 42 } } as unknown as BuildImagePromptInput), /subjectDetails.props must be a string/)
  throws(() => buildImagePrompt({ ...base, hasPosterReferenceImage: "true" } as unknown as BuildImagePromptInput), /hasPosterReferenceImage must be a boolean/)
  throws(() => buildImagePrompt({ ...base, imageDescription: "FAL_KEY=example" }), /without credentials/)
  throws(() => buildImagePrompt({ ...base, extraKeyword: "Bearer dummy-token" }), /without credentials/)
  throws(() => buildImagePrompt({ ...base, imageDescription: "{{COMPOSITION}}" }), /template delimiters/)
})

test("non-food shops use the product variant with studio lighting and no food wording", () => {
  const prompt = buildImagePrompt({ ...base, subjectKind: "product", imageDescription: "하얀 머그컵 하나" })
  match(prompt, /Product: "하얀 머그컵 하나"/)
  match(prompt, /large diffused softbox/)
  match(prompt, /For the product itself, do not invent materials, quantities, attachments, or decorations/)
  doesNotMatch(prompt, /appetizing|ingredients|garnish|cafe or restaurant/)
})

test("new templates with auto use the same palette as the screen (modern first palette)", () => {
  const [palette] = designMoods.modern.palettes
  for (const paletteIndex of [0, 1, 2]) {
    const prompt = buildImagePrompt({ ...base, templateId: "hs-a-2", moodId: "auto", paletteIndex, paletteSource: "design-candidate" })
    deepStrictEqual(prompt.match(/#[0-9A-F]{6}/g), [palette.background, palette.accent])
    doesNotMatch(prompt, /Palette variation:/)
  }
})

test("Figma photo moods keep only atmosphere and texture, never poster layout words", () => {
  for (const [moodId, text] of Object.entries(figmaPhotoMoods)) {
    doesNotMatch(text, /typograph|headline|grid|layout|lettering|text zone|4:5|illustration|#[0-9A-F]{6}/i)
    ok(buildImagePrompt({ ...base, moodId, imageDescription: "딸기 라떼" }).includes(text))
  }
})

test("상업 사진 보정(카페·식당)은 경민님 원문 번역·칸 비율·포스터 무드를 쓰고 진짜 상품을 지켜요", () => {
  const prompt = buildImagePrompt({
    purpose: "reference-food", hasReferenceImage: true, templateId: "hs-a-2", moodId: "natural",
    paletteIndex: 0, paletteSource: "design-candidate", subjectKind: "food",
  })
  match(prompt, /Improve the attached photo into a premium commercial photograph/)
  match(prompt, /Compose it in a \d+:\d+ aspect ratio to fit the poster's photo slot/)
  match(prompt, /Match the poster's selected mood: .*fresh, grounded, calming/)
  ok(prompt.includes(designMoods.natural.palettes[0].background), "palette background")
  match(prompt, /keep the original camera angle/)
  match(prompt, /Keep existing labels, printed marks, and the subject's original colors/)
  match(prompt, /Do not add ingredients, portions, or decorations/)
  doesNotMatch(prompt, /A4|French chic|프렌치/)
  match(prompt, /Do not add any text, logos, or watermarks/)
  throws(() => buildImagePrompt({ purpose: "reference-food", templateId: "hs-a-2", moodId: "natural" } as never), /hasReferenceImage/)
})

test("상업 사진 보정은 예전 템플릿에서도 칸 비율을 넣어요", () => {
  const prompt = buildImagePrompt({ purpose: "reference-food", hasReferenceImage: true, templateId: "promotion-bottom", moodId: "modern", imageSlotIndex: 1 })
  match(prompt, /Compose it in a 9:16 aspect ratio/)
  match(prompt, /right slot.*tall portrait/)
})
