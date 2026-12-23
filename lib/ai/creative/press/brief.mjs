import { openFonts } from "./fonts.mjs"
export const studies = {
  premium:
    "Quiet luxury. Three-quarter elevated view, pale rose marble, one fine pool of light, petite serif title high left and generous breathing room.",
  editorial:
    "Independent food magazine cover. Monumental near eye-level glass offset to the right, asymmetrical typography on left, large delicate roman italic contrasted with Korean serif, warm ivory paper and deep oxblood, thin rules. Natural raking window light.",
  graphic:
    "Pop printmaking. Low-angle glass leaning diagonally right, hard flash, large cherry-red sun disc, cream ground, chunky tightly set angular Hangul and crisp geometric price tab.",
  hand: "Daylight cafe journal. Glass viewed from a slight elevation on linen, soft leaf shadows, airy ink handwriting that follows the rim and a personal brush accent.",
  retro:
    "1970s Seoul soda shop. Slightly high angle, short stout tumbler on a mint laminate counter, scalloped cherry sign and friendly rounded enamel lettering.",
  scale:
    "Experimental Swiss poster. Macro condensation crop at lower right, edge-to-edge vermilion type acts as architecture, vertical side caption, graphic diagonal shadows.",
}
export const copy = {
  title: "딸기라떼",
  price: "6,500원",
  badge: "NEW MENU",
  note: "오늘의 한 잔",
}
const str = { type: "string" },
  num = { type: "integer" },
  decimal = { type: "number" },
  bool = { type: "boolean" },
  fonts = { ...str, enum: Object.keys(openFonts) }
const obj = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})
const run = obj({
  from: num,
  to: num,
  font: fonts,
  size: num,
  sx: decimal,
  sy: decimal,
  angle: num,
  color: str,
})
const facts = obj({
  product: str,
  price: str,
  launch: str,
})
const layer = obj({
  font: fonts,
  x: num,
  y: num,
  size: num,
  tracking: num,
  leading: num,
  split: num,
  align: { ...str, enum: ["left", "center", "right"] },
  angle: num,
  vertical: bool,
  radius: num,
  color: str,
  outline: str,
  stroke: num,
  shadow: num,
  runs: { type: "array", items: run, maxItems: 12 },
})
export const schema = obj({
  facts,
  concept: str,
  relation: str,
  viewingDistance: str,
  graphic: str,
  shot: str,
  ...Object.fromEntries(Object.keys(copy).map((id) => [id, layer])),
})
export function instructions(style) {
  return [
    studies[style],
    "Art direct a launch poster for one Korean cafe strawberry latte. Return facts exactly as provided; do not alter or add facts. The note is non-factual mood copy. Do not infer ingredients, recipe, taste, temperature, origin, packaging, discount or season. Typography, type composition, color, light, graphic form and layout are creative choices. On a 600 x 840 canvas keep a 26 unit trim margin, but choose the composition for this concept rather than repeating a fixed layout. Specify shot in English with product placement, lighting and palette without adding product claims. For each supplied string x is its alignment anchor and y is TOP of ink. Integer size 16..110, tracking -3..8, leading 100..150 percent, split 0 for no break or an in-range character index. Angle -10..10, price horizontal and plainly readable. Color #RRGGBB. `runs` uses ordered, non-overlapping, zero-based [from,to) character ranges and may select font, size, sx/sy, angle and color for individual glyphs. You may also select rotation, vertical setting, curve, outline and shadow when useful; leave them inactive otherwise. Keep all copy inside safe margins and product clear unless the planned overlap is intentional and readable. Do not rewrite copy.",
  ].join(" ")
}
export function imageBrief(mode, style, plan, campaign) {
  if (mode === "B" && campaign) {
    const {
      businessType,
      product,
      price,
      purpose,
      displayCopy,
      direction,
      confirmedDetails = [],
      synthetic = false,
    } = campaign
    if (
      !["bakery", "cafe", "restaurant"].includes(businessType) ||
      typeof product !== "string" ||
      !product.trim() ||
      product.length > 80 ||
      typeof price !== "string" ||
      !price.trim() ||
      price.length > 24 ||
      typeof purpose !== "string" ||
      !purpose.trim() ||
      purpose.length > 160 ||
      typeof direction !== "string" ||
      !direction.trim() ||
      direction.length > 2000 ||
      !Array.isArray(confirmedDetails) ||
      confirmedDetails.length > 8 ||
      !confirmedDetails.every(
        (detail) =>
          typeof detail === "string" && detail.trim() && detail.length <= 120,
      ) ||
      typeof synthetic !== "boolean" ||
      !Array.isArray(displayCopy) ||
      displayCopy.length < 2 ||
      displayCopy.length > 4 ||
      !displayCopy.includes(product) ||
      !displayCopy.includes(price) ||
      new Set(displayCopy).size !== displayCopy.length ||
      !displayCopy.every(
        (text) => typeof text === "string" && text.trim() && text.length <= 40,
      )
    )
      throw Error("MODE B 캠페인 사실과 표시 문구를 확인하세요.")
    const kind = businessType
    const visualDetails = confirmedDetails.length
      ? `Confirmed visual product details: ${confirmedDetails.join("; ")}.`
      : "No additional ingredients, recipe, topping, or serving details are confirmed; keep the product depiction generic."
    return [
      `Create a Korean ${kind} advertising poster for ${product}. Confirmed facts: product ${product}, price ${price}. Purpose: ${purpose}. ${synthetic ? "This is a synthetic concept test without a real product photo or store brand. " : ""}${visualDetails} Purpose is art direction only; do not typeset it unless it is one of the exact strings below. Do not add or depict unconfirmed ingredients, recipe details, toppings, serving conditions, a brand, address, discount, event period, or any other factual claim. Do not add any writing beyond the supplied strings. Full-bleed vertical 3:4, with important content inside the central 90% for a 5:7 trim.`,
      direction,
      `Produce the finished poster with original typography integrated into the image. Typeset each of these exact strings once, and no other writing:`,
      ...displayCopy,
    ].join("\n")
  }
  const common =
    "Create a distinctive Korean cafe launch campaign for a strawberry latte using only the supplied product name, price and launch fact. Do not add or depict unprovided ingredients, recipe layers, toppings, flavor, temperature, origin, packaging, discount or season. Use an unbranded generic serving form and do not invent a logo. Let lighting, color, graphics and composition express the chosen art direction. Full-bleed vertical 3:4, with important content inside the central 90% for a 5:7 trim."
  if (mode === "B")
    return [
      common,
      studies[style],
      "Produce the FINISHED poster, including original bespoke typography integrated with the image, disciplined negative space and expressive lettering. Typeset exactly these four strings, each once; no other writing:",
      ...Object.values(copy),
    ].join("\n")
  return [
    common,
    studies[style],
    "Make ONLY the photographic and graphic plate. No text, glyphs, numbers, boxes or typographic marks. Leave clear low detail negative space for the planned type. Use this art direction and anchor map in 600x840 coordinates, not visible guides:",
    JSON.stringify(plan),
  ].join("\n")
}
