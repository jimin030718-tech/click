import { deepStrictEqual, equal, match, doesNotMatch, ok, throws } from "node:assert/strict"
import { test } from "node:test"
import { finalPosterTemplates, getFinalPosterTemplate } from "./catalog"
import { parsePosterTemplate, getImageComposition } from "./parsePosterTemplate"
import { fitImage, intersect } from "./layoutGeometry"
import { buildImagePrompt } from "../../lib/ai/buildImagePrompt"
import { generateImage, type ImageGenerationServices } from "../../lib/ai/imageGeneration"

test("imports all final exports, links declared IMAGE slots and preserves the original bindings", () => {
  equal(finalPosterTemplates.length, 16)
  const photos = finalPosterTemplates.flatMap((template) => template.imageSlots)
  const logos = finalPosterTemplates.flatMap((template) => template.logoSlots)
  equal(photos.length, 26)
  equal(logos.length, 16)
  deepStrictEqual(photos.map(({ mask }) => mask.type).sort(), [
    ...Array(5).fill("ellipse"), ...Array(5).fill("polygon"), ...Array(16).fill("rectangle"),
  ])
  for (const template of finalPosterTemplates) {
    deepStrictEqual(template.canvas, { x: 0, y: 0, width: 1240, height: 1754 })
    for (const slot of [...template.imageSlots, ...template.logoSlots]) {
      equal(slot.node.type, "IMAGE")
      equal(slot.node.id, slot.slotId)
      equal(slot.node.binding, slot.binding)
      equal(slot.fit, slot.contentRole === "logo" ? "contain" : "cover")
    }
  }
  equal(getFinalPosterTemplate("hs-a-3")?.logoSlots.length, 0)
  deepStrictEqual(getFinalPosterTemplate("hs-c-2")?.logoSlots.map(({ binding }) => binding), ["logo", "logo"])
})

test("retains intentional decoration and excludes explicit and inferred text guides", () => {
  const extended = getFinalPosterTemplate("km-a-extended")!
  ok(extended.contentLayers.some(({ kind, node }) => kind === "decoration" && node.id === "91:37"))
  ok(extended.guides.every(({ evidence }) => evidence === "explicit-id"))
  const hansol = getFinalPosterTemplate("hs-a-1")!
  equal(hansol.guides.length, 4)
  ok(hansol.guides.every(({ evidence }) => evidence === "inferred"))
  for (const template of finalPosterTemplates) {
    for (const { layer } of template.guides) ok(!template.contentLayers.some(({ node }) => node.id === layer.node.id))
  }
  deepStrictEqual(getFinalPosterTemplate("km-c-stacked")?.texts.find(({ node }) => node.name === "가격 · 기간")?.fields, ["price", "period"])
})

test("converts nested parent-local coordinates and preserves ancestor clipping and draw order", () => {
  const frame = { x: 900, y: -800, width: 100, height: 100, id: "root", name: "root", type: "FRAME" }
  const photo = {
    x: 10, y: 20, width: 100, height: 100, id: "p1", name: "photo_1", binding: "photo_1",
    type: "IMAGE", role: "image-slot", mask: "rectangle", fit: "cover", position: { x: 0.5, y: 0.5 },
  }
  const nested = {
    ...frame, id: "nested", x: 5, y: 15, width: 60, height: 60, clipsContent: true, children: [photo],
  }
  const source = {
    templateSchema: { name: "poster-image-slots", version: "1.0", coordinateSpace: "parent-local" },
    canvas: { width: 100, height: 100 }, nodes: [{ ...frame, children: [nested] }],
    imageSlots: ["p1"], logoSlots: [],
  }
  const result = parsePosterTemplate("nested", source)
  deepStrictEqual(result.imageSlots[0].bounds, { x: 15, y: 35, width: 100, height: 100 })
  deepStrictEqual(result.imageSlots[0].visibleBounds, { x: 15, y: 35, width: 50, height: 40 })
  equal(result.imageSlots[0].layerOrder, 1)
  throws(() => parsePosterTemplate("bad", { ...source, imageSlots: ["missing"] }), /Unlisted IMAGE|Missing slot/)
  throws(() => parsePosterTemplate("bad", { ...source, logoSlots: ["p1"] }), /Duplicate slot ID/)
})

test("safe and protected regions follow real masks and the visible poster", () => {
  const triangles = getFinalPosterTemplate("hs-a-2")!
  const [a, b] = triangles.imageSlots.map((_, i) => getImageComposition(triangles, i))
  ok(a.safeZone && b.safeZone)
  equal(intersect(a.safeZone, b.safeZone), null)
  ok(a.protectedRegions.some(({ role }) => role === "photo-overlay"))
  ok(a.protectedRegions.some(({ role }) => role === "text"))
  ok(a.protectedRegions.some(({ role }) => role === "logo"))
  const circle = getFinalPosterTemplate("km-a-centered")!
  const ellipse = getImageComposition(circle, 0)
  ok(ellipse.safeZone && ellipse.safeZone.width < ellipse.slot.bounds.width)
  equal(ellipse.layoutRegion.mask.type, "ellipse")
  const clipped = getFinalPosterTemplate("km-c-main-detail")!
  const { slot, safeZone } = getImageComposition(clipped, 1)
  ok(slot.bounds.x < 0 || slot.bounds.x + slot.bounds.width > clipped.canvas.width ||
    slot.bounds.y + slot.bounds.height > clipped.canvas.height)
  ok(safeZone && safeZone.y + safeZone.height <= clipped.canvas.height)
})

test("strict mask is the default and a soft proposal preserves the base mask while estimating bleed", () => {
  const template = getFinalPosterTemplate("km-b-overlapping")!
  const strict = getImageComposition(template, 0)
  const soft = getImageComposition(template, 0, { mode: "soft-integration", bleedFraction: 0.1 })
  equal(strict.integrationMode, "strict-mask")
  equal(strict.bleedBounds, null)
  equal(soft.integrationMode, "soft-integration")
  deepStrictEqual(soft.layoutRegion, strict.layoutRegion)
  ok(soft.bleedBounds && soft.bleedBounds.width > strict.slot.bounds.width)
  ok(soft.bleedBounds.x >= 0)
  ok(soft.protectedRegions.some(({ role }) => role === "photo-core"))
  throws(() => getImageComposition(template, 0, { mode: "soft-integration", bleedFraction: 1 }), /bleed/)
})

test("builds independent prompts for all real slots and retains legacy template support", () => {
  const base = { purpose: "from-description", moodId: "modern", paletteIndex: 0, imageDescription: "딸기 타르트" } as const
  for (const template of finalPosterTemplates) {
    for (const [index, slot] of template.imageSlots.entries()) {
      const prompt = buildImagePrompt({ ...base, templateId: template.id, imageSlotIndex: index })
      ok(prompt.includes(`fills the ${slot.binding} slot`))
      ok(prompt.includes(`renderer's ${slot.mask.type} crop`))
      match(prompt, /Do not draw the mask shape/)
      match(prompt, /#F0EFEB and #CAD0CF/)
    }
  }
  const detail = buildImagePrompt({ ...base, templateId: "km-c-main-detail", imageSlotIndex: 1,
    imageIntegration: { mode: "soft-integration", bleedFraction: 0.1 } })
  match(detail, /deliberate close-up/)
  match(detail, /separate transparent extension/)
  doesNotMatch(detail, /Keep the entire subject/)
  const background = buildImagePrompt({ ...base, purpose: "background", templateId: "hs-a-2" })
  doesNotMatch(background, /fills the photo_|triangle/i)
  match(buildImagePrompt({ ...base, templateId: "promotion-top" }), /nearly square image slot/)
})

test("preserves ambiguous broad gray panels pending design review", () => {
  for (const [id, nodeId] of [["hs-b-1", "18:75"], ["hs-b-2", "18:82"], ["hs-c-1", "18:154"]]) {
    const template = getFinalPosterTemplate(id)!
    ok(template.reviewGuides.some(({ node }) => node.id === nodeId))
    ok(template.contentLayers.some(({ node, kind }) => node.id === nodeId && kind === "decoration"))
    ok(!template.guides.some(({ layer }) => layer.node.id === nodeId))
  }
})

test("cover respects non-central anchors while contain preserves the full logo", () => {
  const slot = { x: 10, y: 20, width: 100, height: 100 }
  const image = { width: 400, height: 100 }
  deepStrictEqual(fitImage(image, slot, "cover", { x: 1, y: 0.5 }),
    { x: -290, y: 20, width: 400, height: 100 })
  deepStrictEqual(fitImage(image, slot, "contain", { x: 1, y: 0.5 }),
    { x: 10, y: 57.5, width: 100, height: 25 })
})

test("background blend and product overlay have distinct prompts and preserve the base mask at zero bleed", () => {
  const input = { templateId: "hs-a-3", moodId: "auto", purpose: "from-description" } as const
  const template = getFinalPosterTemplate(input.templateId)!
  const strict = getImageComposition(template, 0)
  const blend = { mode: "soft-integration", variant: "background-blend", bleedFraction: 0 } as const
  const result = getImageComposition(template, 0, blend)
  deepStrictEqual(result.layoutRegion, strict.layoutRegion)
  equal(result.bleedBounds, null)
  const blendPrompt = buildImagePrompt({ ...input, imageIntegration: blend })
  match(blendPrompt, /without a second product/)
  doesNotMatch(blendPrompt, /separate transparent extension/)
  match(buildImagePrompt({ ...input, imageIntegration: { ...blend, variant: "product-overlay", bleedFraction: 0.2 } }), /separate transparent extension/)
})

test("generation adapters receive structured placement without trusting client integration settings", async () => {
  let observed: Parameters<ImageGenerationServices["adapter"]["generate"]>[0] | undefined
  const services: ImageGenerationServices = {
    resolveOwnedImage: async () => null,
    resolveAnalysis: async () => null,
    usage: { reserve: async () => ({ status: "reserved", reservationId: "demo", remaining: 2 }), settle: async ({ response }) => response },
    adapter: { generate: async (input) => {
      observed = input
      return { status: "complete", providerRequestId: "demo", imageUrl: "https://mock.example/result.png" }
    } },
    storeResult: async () => ({ url: "https://mock.example/stored.png", assetId: "demo" }),
    resolveIntegration: () => ({ mode: "soft-integration", bleedFraction: 0.1 }),
  }
  const context = { userId: "demo", requestId: "demo" }
  const request = { templateId: "hs-a-1", purpose: "from-description", imageDescription: "Cake", imageSlotIndex: 2 }
  equal((await generateImage(context, { ...request, imageIntegration: { mode: "soft-integration" } }, services)).status, "failed")
  equal(observed, undefined)
  equal((await generateImage(context, request, services)).status, "succeeded")
  const input = observed as unknown as Parameters<ImageGenerationServices["adapter"]["generate"]>[0]
  equal(input.composition?.slot.binding, "photo_3")
  equal(input.composition?.integrationMode, "soft-integration")
  match(input.prompt, /separate transparent extension/)
})
