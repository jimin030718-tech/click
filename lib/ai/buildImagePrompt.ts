import { getImagePromptProfile } from "../../templates/imagePromptProfiles"
import { moodPresets } from "../styles"
import { moodPrompts } from "./moodPrompts"

type ImagePurpose =
  | { purpose: "reference-product"; hasReferenceImage: true }
  | { purpose: "from-description" | "background"; hasReferenceImage?: false }

export type BuildImagePromptInput = ImagePurpose & {
  templateId: string
  moodId: string
  imageDescription?: string
  extraKeyword?: string
  paletteIndex?: number
  /** Zero-based. Defaults to the first photo slot. Used for subject images. */
  imageSlotIndex?: number
}

const purposeDirections = {
  "reference-product": "Create one image based on the supplied product reference. Preserve the original product's shape, proportions, materials, packaging design, existing branding, and printed labels. Keep logos and lettering already printed on the product intact. Adjust lighting, background, and color balance without changing the product's identity or introducing a new product or brand.",
  "from-description": "Create one image that faithfully depicts the user's subject. Give the user's subject and details priority over template styling.",
  background: "Create one standalone background. Use the user's description and keywords only as cues for surfaces, lighting, texture, or color. Keep the scene free of focal subjects, people, products, and props.",
}

const imageConstraints = "Generate a single image without panels, collages, poster layout, or a finished poster design. Do not add advertising copy, prices, event information, titles, new logos, or watermarks. Avoid unrelated objects."

function normalizeText(value: string | undefined, field: string): string | undefined {
  if (value !== undefined && typeof value !== "string") {
    throw new TypeError(`${field} must be a string.`)
  }
  const text = value?.trim()
  if (text && /\bdata:(?:[\w.+-]+\/[\w.+-]+)?(?:;[^\s,]*)?,/i.test(text)) {
    throw new Error(`${field} must contain descriptive text without data URLs.`)
  }
  return text || undefined
}

/** Returns one English image prompt with user-supplied descriptive text preserved. */
export function buildImagePrompt(input: BuildImagePromptInput): string {
  const profile = getImagePromptProfile(input.templateId)
  if (!profile) throw new Error(`Unknown templateId: ${JSON.stringify(input.templateId)}`)

  const preset = moodPresets.find(({ id }) => id === input.moodId)
  if (!preset) throw new Error(`Unknown moodId: ${JSON.stringify(input.moodId)}`)

  const { purpose, paletteIndex, imageSlotIndex, hasReferenceImage } = input
  if (!Object.prototype.hasOwnProperty.call(purposeDirections, purpose)) {
    throw new Error(`Unknown purpose: ${JSON.stringify(purpose)}`)
  }
  if (purpose === "reference-product" && hasReferenceImage !== true) {
    throw new Error('hasReferenceImage must be true for purpose "reference-product".')
  }
  if (purpose !== "reference-product" && hasReferenceImage !== undefined && hasReferenceImage !== false) {
    throw new Error('hasReferenceImage is only supported for purpose "reference-product".')
  }

  if (purpose === "background" && imageSlotIndex !== undefined) {
    throw new Error('imageSlotIndex is only supported for subject image purposes.')
  }
  const slot = imageSlotIndex === undefined ? 0 : imageSlotIndex
  if (!Number.isInteger(slot) || slot < 0 || slot >= profile.slots.length) {
    throw new RangeError(`Invalid imageSlotIndex for ${input.templateId}: expected 0 to ${profile.slots.length - 1}.`)
  }
  if (paletteIndex !== undefined && (!Number.isInteger(paletteIndex) || paletteIndex < 0 || paletteIndex >= preset.palettes.length)) {
    throw new RangeError(`Invalid paletteIndex for ${preset.id}: expected 0 to ${preset.palettes.length - 1}.`)
  }

  const description = normalizeText(input.imageDescription, "imageDescription")
  const keywords = normalizeText(input.extraKeyword, "extraKeyword")
  const mood = moodPrompts[preset.id]
  const sections = [purposeDirections[purpose]]

  if (purpose === "background") {
    sections.push("Composition: Use a continuous backdrop with ample quiet space and no distinct focal object.")
  } else {
    sections.push(`Composition: ${profile.slots[slot]} Keep the entire subject within the safe crop area.`)
    sections.push(`Template styling: ${profile.themeDirection.styling}.`)
    if (purpose === "from-description" && !description && !keywords) {
      sections.push(`Default subject: ${profile.themeDirection.defaultSubject}.`)
    }
  }

  sections.push(
    `Mood: ${mood.atmosphere}. Color: ${mood.color}. Lighting: ${mood.lighting}. Contrast: ${mood.contrast}. Background: ${mood.background}. Texture: ${mood.texture}. Avoid: ${mood.avoid}.`,
  )
  if (paletteIndex !== undefined) {
    const [base, , accent] = preset.palettes[paletteIndex]
    sections.push(`Optional scene colors: Use ${base} and ${accent} as inspiration for the surroundings where appropriate.`)
  }
  if (description) sections.push(`User description:\n${description}`)
  if (keywords) sections.push(`Additional visual keywords:\n${keywords}`)
  sections.push(imageConstraints)
  return sections.join("\n\n")
}
