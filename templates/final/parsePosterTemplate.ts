import { estimateSafeZone, intersect, isConvexPolygon, type Bounds, type Mask, type Point, type Region } from "./layoutGeometry"

type SourceNode = Bounds & {
  id: string
  name: string
  type: string
  children?: SourceNode[]
  rotation?: number
  clipsContent?: boolean
  role?: string
  binding?: string
  mask?: string
  maskPoints?: Point[]
  fit?: string
  position?: { x: number; y: number }
  clip?: boolean
  characters?: string
  textAlignHorizontal?: string
  fills?: { type: string; visible?: boolean; color?: string }[]
}

type SourceTemplate = {
  templateSchema: { name: string; version: string; coordinateSpace: string; layoutNotes?: string[] }
  canvas: { width: number; height: number; clipsContent?: boolean }
  nodes: SourceNode[]
  imageSlots: string[]
  logoSlots: string[]
}

type TextField = "title" | "subtitle" | "price" | "period" | "flavor" | "info"
type Layer = { node: Readonly<SourceNode>; bounds: Bounds; visibleBounds: Bounds | null; clipBounds: Bounds | null; layerOrder: number; parentId?: string }
export type ImageIntegration = { mode: "strict-mask" } | {
  mode: "soft-integration"
  bleedFraction: number
  variant?: "background-blend" | "product-overlay"
}
type CropIntent = "main" | "detail" | "unspecified"
export type ProtectedRegion = Region & { nodeId: string; role: "text" | "logo" | "photo-core" | "photo-overlay" }
export type ImagePlacement = Layer & {
  slotId: string
  binding: string
  contentRole: "product" | "logo"
  mask: Mask
  fit: "cover" | "contain"
  position: { x: number; y: number }
  clip: boolean
  aspectRatio: number
  cropIntent: CropIntent
}

function within(outer: Bounds, inner: Bounds, tolerance: number) {
  return inner.x >= outer.x - tolerance && inner.y >= outer.y - tolerance &&
    inner.x + inner.width <= outer.x + outer.width + tolerance &&
    inner.y + inner.height <= outer.y + outer.height + tolerance
}

function textFields(name: string): TextField[] {
  if (name === "제목") return ["title"]
  if (name === "가격 · 기간") return ["price", "period"]
  if (name === "가격") return ["price"]
  if (name === "기간") return ["period"]
  if (name === "맛") return ["flavor"]
  if (/^부제목/.test(name)) return ["subtitle"]
  return ["info"]
}

function guideFor(text: Layer, layers: readonly Layer[]) {
  const named = layers.find(({ node, parentId, bounds }) => node.type === "RECTANGLE" &&
    parentId === text.parentId && node.id === `${text.node.id}:zone` && within(bounds, text.bounds, 12))
  if (named) return { layer: named, evidence: "explicit-id" as const }
  const matches = layers.filter(({ node, parentId, bounds, layerOrder }) =>
    parentId === text.parentId && layerOrder < text.layerOrder && node.type === "RECTANGLE" &&
    /(?: 영역$|^Rectangle \d+$)/.test(node.name) &&
    node.fills?.some((fill) => fill.type === "SOLID" && fill.visible !== false && fill.color?.toLowerCase() === "#d9d9d9") &&
    within(bounds, text.bounds, 12))
  if (matches.length === 1) return { layer: matches[0], evidence: "inferred" as const }
}

// Generic Figma rectangles require source-specific review. Broad HS panels are
// intentionally left in the content until their text-backplate role is confirmed.
const inferredGuideIds: Readonly<Record<string, readonly string[]>> = {
  "hs-a-1": ["18:55", "48:32", "48:33", "48:35"],
  "hs-a-2": ["49:54"],
  "hs-a-3": ["12:3", "18:7"],
  "hs-c-2": ["22:41"],
}

function cropIntent(binding: string, notes: readonly string[]): CropIntent {
  for (const note of notes) {
    for (const phrase of note.split(",")) {
      const [key, description] = phrase.split("=").map((part) => part.trim())
      if (key !== binding || !description) continue
      if (/확대|디테일|\bDETAIL\b/i.test(description)) return "detail"
      if (/메인|\bMAIN\b/i.test(description)) return "main"
    }
  }
  return "unspecified"
}

function readPlacement(layer: Layer, role: ImagePlacement["contentRole"], notes: readonly string[]): ImagePlacement {
  const { node, bounds } = layer
  const expectedFit = role === "product" ? "cover" : "contain"
  if (node.type !== "IMAGE" || node.role !== (role === "product" ? "image-slot" : "logo-slot") ||
      !node.binding || node.name !== node.binding || node.fit !== expectedFit || !node.position ||
      ![node.position.x, node.position.y].every((value) => Number.isFinite(value) && value >= 0 && value <= 1) ||
      !(bounds.width > 0 && bounds.height > 0)) throw new Error(`Invalid ${role} slot ${node.id}`)
  let mask: Mask
  if (node.mask === "rectangle" || node.mask === "ellipse") mask = { type: node.mask }
  else if (node.mask === "polygon" && node.maskPoints?.every((point) =>
    Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)) && isConvexPolygon(node.maskPoints)) {
    mask = { type: "polygon", points: node.maskPoints }
  } else throw new Error(`Invalid mask on ${node.id}`)
  return {
    ...layer, slotId: node.id, contentRole: role, binding: node.binding, mask, fit: expectedFit,
    position: node.position, clip: node.clip === true, aspectRatio: bounds.width / bounds.height,
    cropIntent: role === "product" ? cropIntent(node.binding, notes) : "unspecified",
  }
}

export function parsePosterTemplate(id: string, raw: unknown) {
  const source = raw as SourceTemplate
  const schema = source?.templateSchema
  const root = source?.nodes?.[0]
  const canvas: Bounds = { x: 0, y: 0, width: source?.canvas?.width, height: source?.canvas?.height }
  if (schema?.name !== "poster-image-slots" || schema.version !== "1.0" || schema.coordinateSpace !== "parent-local" ||
      source.nodes.length !== 1 || root?.type !== "FRAME" ||
      !(canvas.width > 0 && canvas.height > 0) || !Number.isFinite(canvas.width) || !Number.isFinite(canvas.height) ||
      root.width !== canvas.width || root.height !== canvas.height ||
      !Array.isArray(source.imageSlots) || !Array.isArray(source.logoSlots)) throw new Error(`Invalid poster template ${id}`)

  const notes = schema.layoutNotes ?? []
  const layers = new Map<string, Layer>()
  function walk(nodes: readonly SourceNode[], parent: Bounds, clipBounds: Bounds | null, parentId: string) {
    for (const node of nodes) {
      if (!node.id || layers.has(node.id) || (node.rotation ?? 0) !== 0 ||
          ![node.x, node.y, node.width, node.height].every(Number.isFinite) || node.width < 0 || node.height < 0) {
        throw new Error(`Invalid or unsupported node ${node.id} in ${id}`)
      }
      const bounds = { x: parent.x + node.x, y: parent.y + node.y, width: node.width, height: node.height }
      const visibleBounds = clipBounds && intersect(bounds, clipBounds)
      layers.set(node.id, { node, bounds, visibleBounds, clipBounds, layerOrder: layers.size, parentId })
      if (node.children) walk(node.children, bounds, node.clipsContent ? visibleBounds : clipBounds, node.id)
    }
  }
  // Root coordinates are the design canvas position, not poster-local coordinates.
  walk(root.children ?? [], canvas, canvas, root.id)
  const allLayers = [...layers.values()]
  const slotIds = [...source.imageSlots, ...source.logoSlots]
  if (new Set(slotIds).size !== slotIds.length) throw new Error(`Duplicate slot ID in ${id}`)
  if (allLayers.some(({ node }) => node.type === "IMAGE" && !slotIds.includes(node.id))) throw new Error(`Unlisted IMAGE in ${id}`)
  const readSlots = (ids: string[], role: ImagePlacement["contentRole"]) => ids.map((slotId) => {
    const layer = layers.get(slotId)
    if (!layer) throw new Error(`Missing slot ${slotId} in ${id}`)
    return readPlacement(layer, role, notes)
  })
  const imageSlots = readSlots(source.imageSlots, "product")
  const logoSlots = readSlots(source.logoSlots, "logo")
  if (new Set(imageSlots.map(({ binding }) => binding)).size !== imageSlots.length) throw new Error(`Duplicate photo binding in ${id}`)
  const texts = allLayers.filter(({ node }) => node.type === "TEXT").map((layer) => {
    const candidate = guideFor(layer, allLayers)
    const guide = candidate?.evidence === "explicit-id" ||
      (candidate && inferredGuideIds[id]?.includes(candidate.layer.node.id)) ? candidate : undefined
    return { ...layer, fields: textFields(layer.node.name), guide, reviewGuide: guide ? undefined : candidate }
  })
  const guides = texts.flatMap(({ guide }) => guide ? [guide] : [])
  const guideIds = new Set(guides.map(({ layer }) => layer.node.id))
  const classifiedLayers = allLayers.map((layer) => ({
    ...layer,
    kind: guideIds.has(layer.node.id) ? "guide" as const
      : layer.node.type === "IMAGE" ? "image" as const
      : layer.node.type === "TEXT" ? "text" as const : "decoration" as const,
  }))
  const protection: ProtectedRegion[] = [
    ...texts.flatMap((text) => {
      const bounds = (text.guide ?? text.reviewGuide)?.layer.visibleBounds ?? text.visibleBounds
      return bounds ? [{ nodeId: text.node.id, role: "text" as const, mask: { type: "rectangle" as const }, bounds }] : []
    }),
    ...logoSlots.flatMap((slot) => slot.visibleBounds
      ? [{ nodeId: slot.node.id, role: "logo" as const, mask: { type: "rectangle" as const }, bounds: slot.visibleBounds }] : []),
  ]
  return {
    id, canvas, root: { id: root.id, name: root.name, fills: root.fills, clipsContent: root.clipsContent ?? source.canvas.clipsContent },
    notes, imageSlots, logoSlots, texts, guides, protection,
    reviewGuides: texts.flatMap(({ reviewGuide }) => reviewGuide ? [reviewGuide.layer] : []),
    contentLayers: classifiedLayers.filter(({ kind }) => kind !== "guide"),
  }
}

export type SemanticPosterTemplate = ReturnType<typeof parsePosterTemplate>
const strictMask: ImageIntegration = { mode: "strict-mask" }
function inset(bounds: Bounds | null, fraction: number): Bounds | null {
  if (!bounds) return null
  const x = bounds.width * fraction
  const y = bounds.height * fraction
  return { x: bounds.x + x, y: bounds.y + y, width: bounds.width - 2 * x, height: bounds.height - 2 * y }
}

export function getImageComposition(template: SemanticPosterTemplate, index: number, integration: ImageIntegration = strictMask) {
  const slot = template.imageSlots[index]
  if (!Number.isInteger(index) || !slot) throw new RangeError("Unknown image slot index")
  if (integration.mode === "soft-integration" &&
      (!Number.isFinite(integration.bleedFraction) || integration.bleedFraction < 0 || integration.bleedFraction > 0.5)) {
    throw new RangeError("Invalid bleed fraction")
  }

  const getSafe = (image: ImagePlacement, protection: ProtectedRegion[]) => estimateSafeZone(
    { bounds: image.bounds, mask: image.mask }, inset(image.visibleBounds, 0.025), protection,
  )
  const higherPhotos = (image: ImagePlacement): ProtectedRegion[] => template.imageSlots
    .filter((other) => other.layerOrder > image.layerOrder && other.visibleBounds)
    .map((other) => ({ nodeId: other.slotId, role: "photo-overlay", bounds: other.bounds, mask: other.mask, clipBounds: other.visibleBounds ?? undefined }))
  const protectedRegions: ProtectedRegion[] = [...template.protection, ...higherPhotos(slot)]
  for (const other of template.imageSlots) {
    if (other === slot) continue
    const core = getSafe(other, [...template.protection, ...higherPhotos(other)])
    if (core) protectedRegions.push({ nodeId: other.slotId, role: "photo-core", bounds: core, mask: { type: "rectangle" } })
  }

  return {
    slot,
    layoutRegion: { bounds: slot.bounds, mask: slot.mask },
    safeZone: getSafe(slot, protectedRegions),
    safeZoneMethod: "conservative-grid-estimate" as const,
    protectedRegions,
    // Soft integration is a separate compositing layer, bounded by ancestors and the poster.
    bleedBounds: integration.mode === "soft-integration" && integration.bleedFraction > 0 && slot.visibleBounds && slot.clipBounds
      ? intersect(inset(slot.bounds, -integration.bleedFraction)!, slot.clipBounds) : null,
    integrationMode: integration.mode,
    integrationVariant: integration.mode === "soft-integration" ? integration.variant ?? "product-overlay" : undefined,
  }
}
