import type { create } from "./engine"

type Box = ReturnType<typeof create>["design"]["pages"][number][number]
export type Asset = { id: string, role: string, src: string, ratio: number }
type Style = {
  align: "left" | "center" | "right"
  family: string
  weight: number
  color: string
}
export type Reference = { id: string, styles: Record<string, Partial<Style>> }
export const approvedReferences: Reference[] = []
export type Layer = {
  id: string
  kind: "background" | "decoration" | "product" | "text" | "logo"
  x: number
  y: number
  w: number
  h: number
  opacity: number
  visible: boolean
  src?: string
  fill?: string
  text?: string
  size?: number
  style?: Style
  cover?: boolean
}
type Source = {
  design: {
    pages: Box[][]
    bg: string
    ink: string
    font: string
    typography?: Record<string, Style>
  }
  image?: string
  visualLayers?: { id: "background" | "decoration" | "product", image: string }[]
  layerEdits?: Record<string, {
    x: number
    y: number
    visible: boolean
    opacity: number
  }>
  useFlatBackground?: boolean
}
// Bottom to top. Geometry is relative to the 5:7 trim box.
export function toEditor(
  result: Source,
  assets: Asset[] = [],
  index = 0,
  reference?: Reference,
) {
  const { design: d } = result
  const layers: Layer[] = []
  const base = { x: 0, y: 0, w: 1, h: 1, visible: true, opacity: 1 }
  if (result.visualLayers) {
    for (const { id, image } of result.visualLayers) {
      const state = result.layerEdits?.[id]
      layers.push({
        ...base,
        id,
        kind: id,
        src: image,
        cover: true,
        x: (state?.x ?? 0) / 600,
        y: (state?.y ?? 0) / 840,
        visible:
          !(id === "background" && result.useFlatBackground) &&
          (state?.visible ?? true),
        opacity: state?.opacity ?? 1,
      })
    }
  } else if (result.image)
    layers.push({
      ...base,
      id: "art",
      kind: "background",
      src: result.image,
      cover: true,
    })
  else
    layers.push({ ...base, id: "background", kind: "background", fill: d.bg }, {
      ...base,
      id: "decoration",
      kind: "decoration",
      fill: d.ink,
      x: 0.06,
      y: 0.028,
      w: 0.88,
      h: 0.005,
    })
  const page = d.pages[index]
  const key = (v: string) => v.toLowerCase().replace(/[\s\p{P}]/gu, "")
  const seen = new Set(
    page.filter((b) => b.role !== "copy" && b.role !== "photo").map((b) => key(b.text)),
  )
  for (const b of page) {
    const box = {
      ...base,
      id: "box:" + b.id,
      x: b.x / 600,
      y: b.y / 840,
      w: b.w / 600,
      h: b.h / 840,
    }
    if (b.role === "photo") {
      if (b.id === "art" && result.image) continue
      const asset = assets.find((a) => a.id === b.id)
      if (!asset) throw Error("사진을 다시 첨부해 주세요.")
      layers.push({
        ...box,
        kind: asset.role === "logo" ? "logo" : "product",
        src: asset.src,
      })
    } else {
      if (b.role === "copy" && seen.has(key(b.text))) continue
      seen.add(key(b.text))
      const style: Style = {
        align: b.w > 450 ? "left" : "center",
        family: d.font,
        weight: b.role === "copy" ? 600 : 800,
        color: d.ink,
        ...reference?.styles[b.role],
        ...d.typography?.[b.id],
      }
      layers.push({
        ...box,
        kind: "text",
        text: b.text,
        size: b.size / 840,
        style,
      })
    }
  }
  return {
    width: 600,
    height: 840,
    paper: result.image ? d.bg : "#ffffff",
    originalImage: result.image,
    layers,
  }
}
export type Scene = ReturnType<typeof toEditor>

export function preserveEdits(before: Scene, previous: Scene, next: Scene) {
  const ids = previous.layers.map((l) => l.id)
  const layers = next.layers.map((layer) => {
    const original = before.layers.find((l) => l.id === layer.id)
    const edited = previous.layers.find((l) => l.id === layer.id)
    if (original && edited)
      for (const k of ["x", "y", "w", "h", "opacity", "visible"] as const) {
        if (original[k] !== edited[k]) Object.assign(layer, { [k]: edited[k] })
      }
    return layer
  })
  if (ids.length === layers.length && layers.every((l) => ids.includes(l.id)))
    layers.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
  return { ...next, layers }
}
