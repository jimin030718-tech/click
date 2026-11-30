import { deepStrictEqual, doesNotMatch, match, ok, strictEqual, throws } from "node:assert/strict"
import { test } from "node:test"
import { getImagePromptProfile } from "../../templates/imagePromptProfiles"
import { posters, type LayoutKind } from "../posters"
import { moodPresets } from "../styles"
import { buildImagePrompt, type BuildImagePromptInput } from "./buildImagePrompt"
import { moodPrompts } from "./moodPrompts"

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
  match(prompt, /shape, proportions, materials, packaging design, existing branding, and printed labels/)
  match(prompt, /Keep logos and lettering already printed on the product intact/)
  match(prompt, /new logos, or watermarks/)
  match(prompt, /Adjust lighting, background, and color balance/)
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
  ok(prompt.includes(`User description:\n${imageDescription}`))
  ok(prompt.includes(`Additional visual keywords:\n${extraKeyword}`))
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
  for (const prompt of prompts) match(prompt, /Do not add advertising copy, prices, event information, titles, new logos, or watermarks/)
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
