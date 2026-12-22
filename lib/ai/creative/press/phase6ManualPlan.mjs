import { selectReferencePrinciples } from "../referenceKnowledge.mjs"
import { phase6Briefs } from "./phase6Briefs.mjs"

const directions = {
  "cafe-strawberry-latte": {
    audienceHypothesis: "A visual hypothesis for nearby cafe customers, not a verified demographic.",
    concept: "A vivid, contemporary cafe launch campaign built around a diagonal glass silhouette and a restrained pop-art rhythm.",
    photography: "One unbranded tall glass with an opaque blush-pink drink, photographed close with crisp side light and a clean silhouette.",
    typography: "Oversized, compact Hangul display lettering paired with a small, calm price treatment; use only the supplied copy.",
    composition: "Place the glass low and to the right; let the title sweep across the upper left without covering the glass or price.",
    paletteAndTexture: "Use deep cherry, warm white, and one vivid pink accent with a subtle printed-paper grain.",
    graphicTreatment: "Use one oversized cropped circle as a framing device; avoid extra labels and decorative numerals.",
    visualHierarchy: "The menu name leads, the glass anchors the composition, and the price remains immediately scannable.",
    imagePrompt: "Create an asymmetrical full-bleed cafe poster with a large blush-pink drink in a clear glass, diagonally composed against a deep cherry and warm-white graphic field. Give the Korean menu name expressive custom display lettering and keep the exact price clearly readable. Add no unprovided product details or extra text.",
  },
  "korean-kimchi-stew": {
    audienceHypothesis: "A visual hypothesis for nearby lunch customers, not a verified demographic.",
    concept: "A confident neighborhood lunch poster that borrows the visual weight of a traditional Korean menu board without becoming a fixed template.",
    photography: "Show one close, low-angle earthenware bowl of red kimchi stew with atmospheric directional light; do not introduce identifiable unconfirmed ingredients.",
    typography: "Use a strong Korean brush-inspired title with a quiet, high-contrast price in a separate clear area.",
    composition: "Crop the bowl boldly into the lower-left foreground and balance it with a tall, open title area on the right.",
    paletteAndTexture: "Combine deep charcoal, chili red, and muted rice-paper white with restrained ink texture.",
    graphicTreatment: "Use a single irregular ink-like shape behind the title; keep decorative marks subordinate.",
    visualHierarchy: "The dish name and price must read at a glance while the bowl remains the main visual anchor.",
    imagePrompt: "Create a dramatic asymmetrical Korean restaurant lunch poster: a close low-angle earthenware bowl of red kimchi stew cropped into the lower left, with charcoal shadow, chili-red accents, and an open rice-paper-white title field on the right. Use expressive Hangul lettering and a distinct readable price. Do not depict additional identifiable ingredients or add any other writing.",
  },
  "bakery-strawberry-cake": {
    audienceHypothesis: "A visual hypothesis for bakery display customers, not a verified demographic.",
    concept: "A seasonal bakery campaign with a sculptural dessert silhouette and a playful editorial layout.",
    photography: "Frame a single strawberry cake as a clean, sculptural form against a vivid studio backdrop; avoid showing unconfirmed filling or toppings.",
    typography: "Pair a very large rounded Hangul title with a narrow, understated price treatment and generous spacing.",
    composition: "Set the cake off-center near the bottom edge and use a vertical title rhythm through the upper third.",
    paletteAndTexture: "Use raspberry red, soft pink, and pale butter-yellow with a crisp studio-light gradient.",
    graphicTreatment: "Add one simple paper-cut frame that echoes the cake silhouette; no badges or extra copy.",
    visualHierarchy: "The cake and menu name share focus; the exact price sits apart with clear contrast.",
    imagePrompt: "Create a playful seasonal bakery poster with one sculptural strawberry cake form, dramatically off-center against a raspberry-red, soft-pink, and pale-yellow studio backdrop. Set oversized rounded Korean display lettering in a vertical rhythm and keep the exact price separate and legible. Avoid depicting unconfirmed filling or toppings and add no extra writing.",
  },
  "restaurant-cheeseburger": {
    audienceHypothesis: "A visual hypothesis for customers seeking a filling restaurant meal, not a verified demographic.",
    concept: "A bold, graphic main-menu campaign whose visual energy comes from the burger silhouette and sharp editorial contrast.",
    photography: "Show a close three-quarter view of a sesame bun, beef patty, cheese, lettuce, and tomato only, using crisp directional light.",
    typography: "Use wide, sturdy Korean lettering with a compact contrasting price; keep both clear of the burger silhouette.",
    composition: "Tilt the burger across the lower-right diagonal and counterbalance it with a large open title field on the upper left.",
    paletteAndTexture: "Use near-black, warm bun gold, leaf green, and a single tomato-red accent with restrained print grain.",
    graphicTreatment: "Use one angular color block that echoes the burger's diagonal; avoid a boxed price or extra labels.",
    visualHierarchy: "The burger silhouette attracts attention first, followed by the exact menu name and price.",
    imagePrompt: "Create a high-impact restaurant poster with a close three-quarter cheeseburger made only from a sesame bun, beef patty, cheese, lettuce, and tomato. Tilt the burger through the lower-right diagonal against a near-black and warm-gold graphic field; place bold Korean display lettering in the open upper left and keep the exact price legible. Add no unconfirmed ingredients or extra text.",
  },
  "pub-haemul-pajeon": {
    audienceHypothesis: "A visual hypothesis for nearby evening diners, not a verified demographic.",
    concept: "A warm late-evening pub poster with a tactile food close-up and a restrained, hand-printed character.",
    photography: "Show one round haemul-pajeon from a low oblique angle, with a browned surface and warm directional light; do not add visible unconfirmed sides or drinks.",
    typography: "Use confident hand-painted Korean lettering for the menu name and a clean, separate price treatment.",
    composition: "Let the pancake fill the left half and curve the title around the open upper-right space without obscuring the food.",
    paletteAndTexture: "Use dark ink, toasted gold, and muted ivory with subtle paper texture and warm shadows.",
    graphicTreatment: "Add a single rough-edged circular mark echoing the pancake; omit decorative stamps and extra copy.",
    visualHierarchy: "The dish name is the first read, the pancake is the focal image, and the price is easy to find.",
    imagePrompt: "Create a warm evening pub poster centered on one round haemul-pajeon seen from a low oblique angle, filling the left side with a browned, tactile surface. Use dark ink, toasted gold, and muted cream, with hand-painted Korean lettering in the open upper right and a separate clear price. Do not add visible side dishes, drinks, or extra writing.",
  },
}

export function buildPhase6ManualPlan(briefs = phase6Briefs) {
  return {
    directions: briefs.map((brief) => {
      const direction = directions[brief.id]
      if (!direction) throw new Error(`Manual art direction is missing: ${brief.id}`)
      const references = selectReferencePrinciples(brief)
      return {
        id: brief.id,
        ...direction,
        imagePrompt: `${direction.imagePrompt} Design principles: ${references
          .map(({ summary }) => summary)
          .join(" ")}`,
      }
    }),
  }
}
