import type { DesignMoodId } from "../../templates/designMoodPalettes"
import type { moodPresets } from "../styles"

export type MoodId = (typeof moodPresets)[number]["id"]

type MoodPrompt = {
  atmosphere: string
  color: string
  lighting: string
  contrast: string
  background: string
  texture: string
  avoid: string
}

// Execution adaptations of 박경민's visual direction. Palette HEX values come from the selected palette.
export const moodPrompts = {
  auto: {
    atmosphere: "Natural, neutral styling suited to the specified subject or setting",
    color: "Balanced neutrals that complement the material and subject",
    lighting: "Soft, realistic illumination",
    contrast: "Moderate contrast with readable detail",
    background: "Simple and unobtrusive",
    texture: "Believable material texture",
    avoid: "Heavy color casts and aggressive effects",
  },
  modern: {
    atmosphere: "Minimalist commercial art direction",
    color: "A restrained palette with subtle tonal shifts",
    lighting: "Soft diffused lighting",
    contrast: "Clear tonal separation with balanced illumination",
    background: "Clean surfaces, subtle geometry, and natural negative space",
    texture: "Refined matte surfaces with fine detail",
    avoid: "Busy patterns and hard reflections",
  },
  maximal: {
    atmosphere: "High-impact commercial art direction with energetic visual rhythm",
    color: "Bold color blocks in the surroundings",
    lighting: "Dynamic directional lighting with controlled highlights",
    contrast: "Strong color contrast and readable shadows",
    background: "Expressive abstract shapes balanced with quiet open space",
    texture: "Clean surfaces with selective gloss",
    avoid: "Visual clutter, excessive glare, and distracting props",
  },
  natural: {
    atmosphere: "Warm, inviting commercial art direction",
    color: "Warm, natural tones with soft accents",
    lighting: "Soft natural daylight",
    contrast: "Gentle shadows and gradual tonal transitions",
    background: "Simple organic forms and natural surfaces",
    texture: "Authentic wood, linen, and paper textures",
    avoid: "Artificial shine and harsh color casts",
  },
  retro: {
    atmosphere: "Nostalgic vintage commercial art direction",
    color: "Controlled faded color treatment in the surroundings",
    lighting: "Soft, warm directional light",
    contrast: "Moderate contrast with gently lifted shadows",
    background: "Retro geometric details on simple vintage surfaces",
    texture: "Subtle analog film grain and aged paper texture",
    avoid: "Heavy distressing, neon effects, and fake vintage signage",
  },
  dark: {
    atmosphere: "Refined, low-key premium photography",
    color: "Restrained colors with selective highlights",
    lighting: "Controlled directional studio lighting",
    contrast: "Refined shadows and highlights with strong visual separation",
    background: "Understated studio surfaces with restrained luxury styling",
    texture: "Elegant matte or subtly reflective finishes",
    avoid: "Crushed shadows, harsh glare, and excessive metallic effects",
  },
  fresh: {
    atmosphere: "Bright, playful pop imagery",
    color: "Fresh and energetic color contrast in the surroundings",
    lighting: "Crisp, clean lighting",
    contrast: "Clear separation with light shadows and legible detail",
    background: "Playful background geometry in a light, youthful atmosphere",
    texture: "Realistic textures and crisp material detail",
    avoid: "Muddy tones, excessive saturation, and busy decoration",
  },
} as const satisfies Record<MoodId, MoodPrompt>

// Derived directions for 김한솔's PPT palette slots. These do not use the Figma node order.
export const paletteArtDirections = {
  modern: [
    "Use warm taupe surroundings, refined matte materials, and restrained lighting.",
    "Use a bright, clean studio treatment with high clarity and neutral surfaces.",
    "Use subtle organic forms, a muted sage-toned backdrop, and soft natural daylight.",
  ],
  maximal: [
    "Use an energetic orange backdrop with strong tonal contrast.",
    "Use a deep red backdrop and restrained dramatic lighting.",
    "Use bold, lively blocks of color and expressive abstract shapes in the backdrop.",
  ],
  natural: [
    "Pair warm beige surroundings with natural daylight and wood or linen textures.",
    "Pair deep brown surfaces with warm reflected light and artisanal materials.",
    "Use a cream backdrop with warm, terracotta-like surface textures.",
  ],
  retro: [
    "Use vintage print finishes with restrained paper grain.",
    "Use a classic red treatment with the subtle character of old print.",
    "Use muted blue surroundings with a quiet analog film finish.",
  ],
  dark: [
    "Use black surroundings with gold accents under refined studio lighting.",
    "Use a monochrome treatment with restrained metallic surfaces.",
    "Use deep brown and burgundy accents with warm, subdued lighting.",
  ],
  fresh: [
    "Use a refreshing, lively contrast between the selected scene colors.",
    "Use bright natural daylight and fresh organic background shapes.",
    "Use coral color fields and bright, cheerful lighting.",
  ],
} as const satisfies Record<DesignMoodId, readonly [string, string, string]>
