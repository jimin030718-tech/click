import { deepStrictEqual, doesNotMatch, match, ok, strictEqual } from "node:assert/strict"
import { createHash } from "node:crypto"
import { test } from "node:test"
import { designMoods, type DesignMoodId } from "../../templates/designMoodPalettes"
import { figmaMoodPromptSources } from "../../templates/figmaMoodPromptSources"
import { buildImagePrompt } from "./buildImagePrompt"
import { moodPrompts, paletteArtDirections } from "./moodPrompts"

const base = { templateId: "promotion-top", imageDescription: "딸기 타르트 두 조각" } as const
const moodIds = Object.keys(designMoods) as DesignMoodId[]

test("Figma source records preserve the 16 supplied originals and explicitly identify the missing nodes", () => {
  const sources = Object.values(figmaMoodPromptSources.moods).flat()
  strictEqual(sources.length, 18)
  strictEqual(sources.filter(({ status }) => status === "confirmed").length, 16)
  deepStrictEqual(sources.filter(({ status }) => status === "missing").map(({ nodeId, text }) => [nodeId, text]), [
    ["135:106", null], ["135:17", null],
  ])
  const snapshot = sources.map(({ nodeId, status, text }) => [nodeId, status, text])
  const digest = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex")
  strictEqual(digest, "51cbb7f060fb58bed6967f2ff2dae52f30fe312367240c8fdce7132fd8947a8e")
})

test("candidate variations use all 18 PPT palette slots without importing Figma HEX or layouts", () => {
  deepStrictEqual(Object.keys(paletteArtDirections), moodIds)
  for (const moodId of moodIds) {
    const variations = paletteArtDirections[moodId]
    strictEqual(new Set(variations).size, 3)
    for (const [paletteIndex, palette] of designMoods[moodId].palettes.entries()) {
      const prompt = buildImagePrompt({ ...base, moodId, purpose: "from-description", paletteIndex, paletteSource: "design-candidate" })
      match(prompt, /1\.01:1 width to height/)
      ok(prompt.includes(`Mood: ${moodPrompts[moodId].atmosphere}`))
      ok(prompt.includes(`Palette variation: ${variations[paletteIndex]}`))
      deepStrictEqual(prompt.match(/#[0-9A-F]{6}/g), [palette.background, palette.accent])
      doesNotMatch(prompt, /4:5|vertical format|headline|supporting (?:text|information)|typography/i)
      match(prompt, /Do not add advertising copy, prices/)
      doesNotMatch(buildImagePrompt({ ...base, moodId, purpose: "from-description", paletteIndex }), /Palette variation:/)
    }
  }
})

test("every mood retains source identity and slot precedence, while backgrounds stay subject-free", () => {
  for (const moodId of moodIds) {
    const prompt = buildImagePrompt({
      ...base, moodId, purpose: "reference-product", hasReferenceImage: true, paletteIndex: 0,
      paletteSource: "design-candidate", hasPosterReferenceImage: true,
    })
    match(prompt, /Preserve the source product's shape, original colors, quantity, materials, packaging, and existing labels before applying any mood/)
    match(prompt, /fixed output constraints first.*original product identity.*explicit product details.*slot crop and placement.*selected mood.*selected palette.*palette variation.*supplied poster reference.*additional visual keywords/)
    match(prompt, /Keep all existing brand marks and printed labels consistent with the source/)
    match(prompt, /Do not generate advertising slogans, extra typography, watermarks/)
    doesNotMatch(prompt, /4:5/)
    const background = buildImagePrompt({ ...base, imageDescription: undefined, moodId, purpose: "background", paletteIndex: 1, paletteSource: "design-candidate" })
    match(background, /free of focal subjects, people, products, and props/)
    ok(background.includes(paletteArtDirections[moodId][1]))
    doesNotMatch(background, /Default subject|Fit one|product reference|photograph the product|4:5|headlines/i)
  }
})

test("auto keeps neutral guidance with no derived palette variation", () => {
  const prompt = buildImagePrompt({ ...base, moodId: "auto", purpose: "from-description", paletteIndex: 0, paletteSource: "design-candidate" })
  match(prompt, /Natural, neutral styling/)
  match(prompt, /#E8E5DF and #FFFFFF/)
  doesNotMatch(prompt, /Palette variation:/)
})
