import { moodPresets } from "../styles"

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
    atmosphere: "Clean, minimal editorial photography",
    color: "Quiet off-white and gray with muted accents",
    lighting: "Broad, diffused studio light",
    contrast: "Controlled tonal separation",
    background: "Uncluttered surfaces with generous negative space",
    texture: "Smooth matte surfaces and fine detail",
    avoid: "Busy patterns and hard reflections",
  },
  maximal: {
    atmosphere: "Vivid, energetic event imagery",
    color: "Bold saturated colors used in deliberate blocks",
    lighting: "Bright directional light with crisp edges",
    contrast: "Strong tonal separation with controlled shadows",
    background: "Punchy graphic shapes with a clean distribution of visual weight",
    texture: "Clean, tactile finishes with selective gloss",
    avoid: "Visual clutter, excessive glare, and distracting props",
  },
  natural: {
    atmosphere: "Warm, relaxed imagery with an organic feel",
    color: "Warm beige, wood tones, and soft botanical accents",
    lighting: "Gentle daylight with warm highlights",
    contrast: "Soft shadows and gradual tonal transitions",
    background: "Simple wood or neutral natural surfaces",
    texture: "Subtle wood grain, fiber, and believable material detail",
    avoid: "Artificial shine and harsh color casts",
  },
  retro: {
    atmosphere: "Warm, nostalgic analog photography",
    color: "Faded orange and warm vintage tones with muted accents",
    lighting: "Soft, warm directional light",
    contrast: "Moderate contrast with gently lifted shadows",
    background: "Simple period-inspired surfaces",
    texture: "Fine film grain and lightly worn matte finishes",
    avoid: "Heavy distressing, neon effects, and fake vintage signage",
  },
  dark: {
    atmosphere: "Refined, low-key premium photography",
    color: "Charcoal and restrained warm gold-toned accents",
    lighting: "Controlled directional lighting with subtle highlights",
    contrast: "Deep shadows with enough separation to retain detail",
    background: "Dark, understated studio surfaces",
    texture: "Rich matte surfaces with selective metallic sheen",
    avoid: "Crushed shadows, harsh glare, and excessive metallic effects",
  },
  fresh: {
    atmosphere: "Bright, playful pop imagery",
    color: "Lively lime, coral, and complementary bright accents",
    lighting: "Bright, even daylight with light shadows",
    contrast: "Crisp color separation with clear highlights",
    background: "Airy surfaces with simple color blocking",
    texture: "Clean, fresh surfaces and crisp material detail",
    avoid: "Muddy tones, excessive saturation, and busy decoration",
  },
} as const satisfies Record<MoodId, MoodPrompt>
