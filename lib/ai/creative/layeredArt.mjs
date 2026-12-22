// Text stays editable in the CLICK canvas. The provider creates the visual only.
export const fullCanvasRatio = "3:4"
export const layerDescriptions = [
  { id: "background", name: "배경", description: "Layer 0: reconstruct the clean opaque background, original lighting and texture; remove all movable foreground objects." },
  { id: "decoration", name: "장식 및 보조 요소", description: "Layer 1: existing decorative elements, supporting props and graphic accents behind the featured product; transparent elsewhere. Do not invent elements." },
  { id: "product", name: "주요 상품", description: "Layer 2: the featured product or group of products, including its original silhouette, transparent edges, attached shadows and authentic packaging; transparent elsewhere. Preserve identity." },
]

export function artPrompt(plan, revised = false, typography = {}) {
  const art = plan.layers.find((b) => b.id === "art")
  // Match the actual print canvas (5:7) to the slightly wider API canvas (3:4).
  // Renderer center-crops 2.38% per side; explicitly place safe regions accordingly.
  const mapBounds = ({ x, y, w, h, role }) => ({
    ...(role ? { role } : {}),
    left: Number((0.02381 + x / 600 * 0.95238).toFixed(4)),
    top: Number((y / 840).toFixed(4)),
    width: Number((w / 600 * 0.95238).toFixed(4)),
    height: Number((h / 840).toFixed(4)),
  })
  return [
    revised ? "Refine the existing poster artwork." : "Create a premium, full-bleed vertical commercial poster VISUAL for a Korean food-service business.",
    "Deliver the art-directed visual substrate for a professional print advertisement: editorial product photography, deliberate hierarchy, sophisticated palette, natural shadows, dimensional lighting and a cohesive background. Use restrained decorative accents that belong to the same scene.",
    "The final CLICK editor adds all Korean typography, factual information and logos independently. Do not render any ad copy, letters, numbers, watermarks, borders, grid lines, boxes or placeholder marks. Preserve pre-existing real packaging markings only when present in the supplied product photo.",
    "Keep each reserved region calm, low-detail and consistently contrast-safe against the designated ink; allow subtle atmospheric texture rather than drawing rectangle-shaped panels. Do not put main products or high-contrast decor behind typography. Let atmosphere and shadows flow naturally outside the main product footprint without obscuring text and logo regions.",
    "Keep all key objects separable from the background by their natural silhouette. Decorative elements should be independently separable. Preserve every actual product's identity, ingredients, quantity, and packaging. Do not invent side dishes or product claims.",
    "No text overlays. Artwork goes edge to edge. The final crop trims a narrow strip from each side, so keep important elements away from both side edges.",
    "Coordinate values are normalized to the full 3:4 image, top-left origin. They describe composition, not marks to draw.",
    JSON.stringify({ concept: plan.concept, basePalette: plan.bg, ink: plan.ink, visualBrief: plan.imagePrompt, hero: mapBounds(art), reserved: plan.layers.filter(b => b.id !== "art").map(b => ({ ...mapBounds(b), ...(typography[b.id] ? { ink: typography[b.id].color } : {}) })) }),
  ].join("\n")
}

export async function inspectLayers(original, buffers, diagnostics = {}) {
  const { default: sharp } = await import("sharp")
  const size = (b) => [b.readUInt32BE(16), b.readUInt32BE(20)]
  const [w, h] = size(buffers[0])
  const [ow, oh] = size(original)
  // all PNGs must use the same full-canvas registration, and match the source ratio.
  if (buffers.some((b) => {
    const [bw, bh] = size(b)
    return bw !== w || bh !== h
  }) || Math.abs(w / h - ow / oh) > 0.015)
    throw Error("크기 불일치")
  // No need to require identical resolution when the provider returns a different
  // 2K pixel-area tier. All transforms are in normalized coordinates.
  const raw = async (b) => sharp(b, { limitInputPixels: 20_000_000 })
    .toColourspace("srgb").ensureAlpha().raw().toBuffer()
  const stats = diagnostics.alpha = []
  const pixels = w * h
  const maxRepair = Math.min(512, Math.floor(pixels * 0.001))
  let repaired
  for (const [index, buffer] of buffers.entries()) {
    const bytes = await raw(buffer)
    let clear = 0, solid = 0, minimum = 255
    let left = w, top = h, right = -1, bottom = -1
    for (let j = 3; j < bytes.length; j += 4) {
      const alpha = bytes[j]
      minimum = Math.min(minimum, alpha)
      if (alpha === 0) { clear++; continue }
      if (alpha === 255) solid++
      const pixel = (j - 3) / 4
      const x = pixel % w, y = Math.floor(pixel / w)
      left = Math.min(left, x); right = Math.max(right, x)
      top = Math.min(top, y); bottom = Math.max(bottom, y)
    }
    stats.push({ index, pixels, clear, solid, partial: pixels - clear - solid,
      minimum, visibleBounds: right < 0 ? null : [left, top, right, bottom] })
    if (index === 0 && minimum === 254 && pixels - solid <= maxRepair) {
      for (let j = 3; j < bytes.length; j += 4) bytes[j] = 255
      repaired = await sharp(bytes, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer()
    }
  }
  const base = repaired ?? buffers[0]
  diagnostics.repairCandidatePixels = repaired ? stats[0].partial : 0
  diagnostics.possibleOrderMismatch = stats[0].clear > 0 &&
    stats.slice(1).some(s => s.solid === pixels)
  diagnostics.background = stats[0].solid === pixels ? "opaque"
    : repaired ? "minor-alpha" : stats[0].clear ? "missing-pixels" : "partial-alpha"
  const sampleSize = 192
  const sample = async (b) => sharp(b, { limitInputPixels: 20_000_000 })
    .resize(sampleSize, sampleSize, { fit: "fill" })
    .toColourspace("srgb").ensureAlpha().raw().toBuffer()
  const reference = await sample(original)
  const composite = await sharp(base, { limitInputPixels: 20_000_000 })
    .composite(buffers.slice(1).map((input) => ({ input, blend: "over" })))
    .png().toBuffer()
  const actual = await sample(composite)
  let sum = 0, large = 0
  for (let i = 0; i < actual.length; i += 4) {
    const diff = (Math.abs(reference[i]-actual[i]) + Math.abs(reference[i+1]-actual[i+1]) + Math.abs(reference[i+2]-actual[i+2])) / 3
    sum += diff
    if (diff > 48) large++
  }
  const mean = sum / (sampleSize * sampleSize) / 255
  const largeFraction = large / (sampleSize * sampleSize)
  // Conservative initial engineering thresholds. Real product/semantic verification
  // remains necessary: matching pixel metrics alone cannot detect every wrong layer.
  Object.assign(diagnostics, { meanError: mean, largeDifferenceFraction: largeFraction })
  if (!repaired && stats[0].solid !== pixels) throw Error("배경 투명")
  for (const s of stats.slice(1)) {
    if (s.index === 1 && s.clear === pixels) continue // optional decoration
    if (s.clear < pixels * 0.01 || s.clear === pixels) throw Error("전경 알파 오류")
  }
  if (mean > 0.06 || largeFraction > 0.12) throw Error("재합성 차이")
  // Only publish corrected bytes after all checks pass.
  if (repaired) buffers[0] = repaired
  return { width: w, height: h, meanError: mean, largeDifferenceFraction: largeFraction }
}
