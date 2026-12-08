import { getFinalPosterTemplate } from "./catalog"
import { intersect, type Bounds } from "./layoutGeometry"
import { getImageComposition, type ImageIntegration } from "./parsePosterTemplate"

function percentRect(box: Bounds, frame: Bounds) {
  const pct = (value: number) => Math.round(value * 100)
  return `x ${pct((box.x - frame.x) / frame.width)}%, y ${pct((box.y - frame.y) / frame.height)}%, width ${pct(box.width / frame.width)}%, height ${pct(box.height / frame.height)}%`
}

export function getFinalImageComposition(id: string, index: number, integration?: ImageIntegration) {
  const template = getFinalPosterTemplate(id)
  return template && getImageComposition(template, index, integration)
}

export function describeImageComposition(
  composition: NonNullable<ReturnType<typeof getFinalImageComposition>>,
  canvas: Bounds,
) {
  const { slot, safeZone, layoutRegion, bleedBounds, protectedRegions, integrationVariant } = composition
  const position = percentRect(slot.visibleBounds ?? slot.bounds, canvas)
  const protect = protectedRegions.flatMap((area) => {
    // An irregular overlay's bounding box can cover the entire slot even when only a corner is hidden.
    if (area.role === "photo-overlay") return []
    const overlap = intersect(area.clipBounds ?? area.bounds, bleedBounds ?? slot.bounds)
    return overlap ? [`${area.role} at ${percentRect(overlap, bleedBounds ?? slot.bounds)}`] : []
  })
  return [
    `This image fills the ${slot.binding} slot at ${position} of the poster. Use its ${slot.aspectRatio.toFixed(2)}:1 width-to-height ratio and compose for the renderer's ${layoutRegion.mask.type} crop.`,
    "Use these spatial cues only for composition. Do not draw the mask shape, a frame, guides, coordinate labels, or placeholders.",
    safeZone
      ? `Place essential product features inside the estimated safe area within the slot (${percentRect(safeZone, slot.bounds)}).`
      : "No reliable unobstructed safe area was estimated. Keep the composition simple and review the placed crop before finalizing.",
    slot.cropIntent === "detail"
      ? "Use a deliberate close-up of the most recognizable detail. An intentional edge crop is allowed."
      : "Keep essential product features visible after placement and avoid accidental clipping.",
    protect.length
      ? `Keep complex imagery and key product details out of these protected areas relative to the ${bleedBounds ? "expanded region" : "slot"}: ${protect.join("; ")}. Quiet texture may continue behind text.`
      : "",
    integrationVariant === "background-blend"
      ? "Keep the product in the mask. Match the poster background's color, texture and lighting near the crop edge. Any extension must be a separate low-detail background treatment, without a second product."
      : integrationVariant === "product-overlay" && bleedBounds
        ? "The composition may support a separate transparent extension for subtle shadows or edges, subject to protected regions. Keep the base image usable on its own."
        : "Keep the result usable inside the strict crop. Do not rely on content beyond the mask.",
    "For related slots, maintain consistent product appearance, lighting and color while varying the framing.",
  ].filter(Boolean).join(" ")
}
