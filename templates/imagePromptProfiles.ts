import { posters, type LayoutKind } from "../lib/posters"
import { finalPosterTemplates } from "./final/catalog"

type ThemeDirection = { readonly styling: string; readonly defaultSubject: string }

const themeDirections: Readonly<Record<string, ThemeDirection>> = {
  community: { styling: "An approachable, human-scale perspective", defaultSubject: "A shared neighborhood activity" },
  music: { styling: "An intimate composition with a gentle sense of movement", defaultSubject: "An outdoor acoustic performance" },
  notice: { styling: "Restrained editorial framing with an uncluttered focal point", defaultSubject: "A quiet storefront detail" },
  bookstore: { styling: "An intimate, contemplative perspective", defaultSubject: "A neighborhood bookshop or a small arrangement of books" },
  promotion: { styling: "A clear presentation with distinct separation around the focal subject", defaultSubject: "A simple seasonal still life" },
}

const slotDirections = {
  top: [
    "Fit one nearly square image slot (about 1.01:1 width to height). Keep the focal area centered with breathing room on all sides.",
  ],
  bottom: [
    "Fit the left slot as one tall portrait image (about 0.49:1 width to height). Keep the focal area near the center and clear of the right edge where the slots meet.",
    "Fit the right slot as one tall portrait image (about 0.49:1 width to height). Keep the focal area near the center and clear of the left edge where the slots meet.",
  ],
  middle: [
    "Fit the upper slot as one landscape image (about 1.41:1 width to height). Keep important detail in the upper central area and clear of the lower edge and center overlay.",
    "Fit the lower slot as one landscape image (about 1.41:1 width to height). Keep important detail in the lower central area and clear of the upper edge and center overlay.",
  ],
  image: [
    "Fit one 1:1 square image for a circular crop. Keep the entire focal subject centered well inside the circle and leave generous clearance at the edges and corners.",
  ],
} as const satisfies Record<LayoutKind, readonly string[]>

export type ImagePromptProfile = {
  readonly themeDirection: ThemeDirection
  readonly slots: readonly string[]
}

const profiles = new Map<string, ImagePromptProfile>(
  posters.map(({ id, type, layout }) => {
    const themeDirection = themeDirections[type]
    if (!themeDirection) throw new Error(`Missing image direction for theme: ${type}`)
    return [id, { themeDirection, slots: slotDirections[layout] }]
  }),
)

for (const template of finalPosterTemplates) {
  if (profiles.has(template.id)) throw new Error(`Duplicate template ID: ${template.id}`)
  profiles.set(template.id, {
    themeDirection: {
      styling: "Use a coherent style across the poster's image slots",
      defaultSubject: "A simple product presentation",
    },
    slots: template.imageSlots.map(({ binding }) => binding),
  })
}

export function getImagePromptProfile(templateId: string): ImagePromptProfile | undefined {
  return profiles.get(templateId)
}
