import type { DesignMoodId } from "./designMoodPalettes"

type FigmaMoodSource = {
  readonly nodeId: string
} & (
  | { readonly status: "confirmed"; readonly text: string }
  | { readonly status: "missing"; readonly text: null }
)

// Entries follow the Figma source order, independently of the PPT palette order.
export const figmaMoodPromptSources = {
  author: "박경민",
  source: "https://www.figma.com/design/j5KreIjsaY0r8jWCTAjfFQ/?node-id=135-110",
  moods: {
    modern: [
      {
        nodeId: "135:35",
        status: "confirmed",
        text: "Create a minimalist editorial poster using pure white (#FFFFFF), near black (#171717), and light grey (#D9D9D9). Apply Swiss-inspired typography, a strict modular grid, large negative space, precise alignment, and clear visual hierarchy. Use only essential graphic elements, with one bold headline and small supporting information. Clean, rational, and timeless. Vertical 4:5 format.",
      },
      {
        nodeId: "135:36",
        status: "confirmed",
        text: "Design a calm minimalist poster using warm ivory (#F5F1E8), sage green (#9AAE9A), and dark olive (#39463B). Use delicate sans-serif typography, airy spacing, subtle organic geometry, and a balanced editorial grid. Maintain soft visual contrast while keeping the headline, secondary information, and details clearly organized. Vertical 4:5 format.",
      },
      {
        nodeId: "135:37",
        status: "confirmed",
        text: "Create a cool-toned minimalist poster using pale blue (#DCE8F0), steel blue (#6D879C), and deep navy (#23384A). Feature crisp modern typography, subtle lines, restrained geometric elements, asymmetric negative space, and a precise information hierarchy. Calm, contemporary, and architectural. Vertical 4:5 format.",
      },
    ],
    maximal: [
      {
        nodeId: "135:105",
        status: "confirmed",
        text: "Create a high-impact neon pop poster using electric blue (#2456FF), neon lime (#DFFF35), and near black (#111111). Use oversized condensed sans-serif typography, dramatic contrast, diagonal geometric forms, and energetic asymmetric composition. Make the main headline instantly recognizable with a strong promotional hierarchy. Vertical 4:5 format.",
      },
      {
        nodeId: "135:106",
        status: "missing",
        text: null,
      },
      {
        nodeId: "135:107",
        status: "confirmed",
        text: "Create an experimental electric pop poster using hot magenta (#F12B9B), vivid orange (#FF7533), and deep violet (#4B2585). Feature dramatic oversized lettering, expressive abstract forms, layered color fields, and unconventional asymmetrical alignment. High energy, youthful, and visually striking, with controlled typography hierarchy. Vertical 4:5 format.",
      },
    ],
    natural: [
      {
        nodeId: "135:83",
        status: "confirmed",
        text: "Create a botanical-inspired natural poster using forest green (#365846), sage (#A8B89D), and warm ivory (#F1EBDD). Feature delicate botanical illustrations, organic silhouettes, subtle paper texture, and elegant humanist typography. Use generous breathing room and a gentle but clear information hierarchy. Fresh, grounded, and calming. Vertical 4:5 format.",
      },
      {
        nodeId: "135:84",
        status: "confirmed",
        text: "Design an earthy natural poster using terracotta (#BB795C), sand beige (#D9C5A5), and deep umber (#554536). Include organic curves, tactile recycled paper textures, minimal hand-drawn details, and warm editorial typography. Establish a balanced layout with an expressive headline and clean text areas. Artisanal and welcoming. Vertical 4:5 format.",
      },
      {
        nodeId: "135:85",
        status: "confirmed",
        text: "Create a fresh nature-inspired poster using pale mint (#D9E9D6), soft lemon (#F2E7A2), and muted leaf green (#68836C). Apply light organic forms, subtle botanical details, airy modern typography, and abundant negative space. Keep the layout refreshing, approachable, and clearly organized for promotional information. Vertical 4:5 format.",
      },
    ],
    retro: [
      {
        nodeId: "135:67",
        status: "confirmed",
        text: "Create a nostalgic 1970s-inspired retro poster using mustard yellow (#D9A441), burnt orange (#C9633B), and dark brown (#513B30). Use expressive vintage serif typography, curved shapes, faded ink, and subtle aged paper grain. Build a warm editorial composition with a dominant headline and clearly arranged event information. Vertical 4:5 format.",
      },
      {
        nodeId: "135:68",
        status: "confirmed",
        text: "Design a vintage Americana-inspired poster with cherry red (#C8403B), dusty blue (#547B91), and warm cream (#F3E7CF). Use bold retro display lettering, old print textures, simple illustrated motifs, and balanced geometric framing. Create a lively nostalgic atmosphere with readable typography and structured content sections. Vertical 4:5 format.",
      },
      {
        nodeId: "135:69",
        status: "confirmed",
        text: "Create a muted analog film-inspired poster using olive green (#72765B), faded beige (#D8C8A9), and espresso brown (#453A32). Incorporate understated vintage typography, film grain, faded color treatment, subtle imperfect print edges, and asymmetric editorial spacing. Evoke quiet nostalgia with strong text hierarchy. Vertical 4:5 format.",
      },
    ],
    dark: [
      {
        nodeId: "135:17",
        status: "missing",
        text: null,
      },
      {
        nodeId: "135:18",
        status: "confirmed",
        text: "Design an elegant contemporary luxury poster using burgundy (#542C38), warm cream (#E8DED0), and charcoal (#292727). Feature oversized refined serif typography, an asymmetrical editorial composition, understated geometric details, and generous margins. Create an intimate, mature, premium atmosphere with strong headline hierarchy and clean supporting text zones. Vertical 4:5 format.",
      },
      {
        nodeId: "135:21",
        status: "confirmed",
        text: "Create a contemporary high-end poster with metallic silver (#BFC3C7), slate blue (#303B4A), and off-white (#F7F7F4). Use sophisticated modern sans-serif typography, a structured grid, subtle reflective metallic textures, precise alignment, and spacious composition. Emphasize restrained futuristic elegance and clearly separated content areas. Vertical 4:5 format.",
      },
    ],
    fresh: [
      {
        nodeId: "135:51",
        status: "confirmed",
        text: "Create a playful kitsch poster using candy pink (#FF8EC7), butter yellow (#FFE47A), and lilac (#B69AF5). Use oversized bubbly typography, sticker-like shapes, doodles, irregular frames, and layered graphic elements. Build a joyful, whimsical composition while keeping the main headline clearly dominant and event details readable. Vertical 4:5 format.",
      },
      {
        nodeId: "135:52",
        status: "confirmed",
        text: "Design a vibrant toy-inspired kitsch poster with tangerine orange (#FF8A38), sky blue (#74C9F5), and cream (#FFF1D6). Include chunky rounded typography, playful geometric cutouts, whimsical illustrations, and dynamic asymmetric placement. Maintain a clear focal point and organized supporting text despite the lively composition. Vertical 4:5 format.",
      },
      {
        nodeId: "135:53",
        status: "confirmed",
        text: "Create an eccentric kitsch poster using acid lime (#D9F45A), vibrant purple (#7C45C8), and bubblegum pink (#FFB4D2). Combine distorted bold typography, collage elements, irregular silhouettes, exaggerated outlines, and playful visual clashes. Make it quirky and expressive with a strong hierarchy and designated clean text zones. Vertical 4:5 format.",
      },
    ],
  } satisfies Record<DesignMoodId, readonly [FigmaMoodSource, FigmaMoodSource, FigmaMoodSource]>,
} as const
