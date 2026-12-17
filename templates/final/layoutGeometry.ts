export type Bounds = { x: number; y: number; width: number; height: number }
export type Point = readonly [number, number]
export type Mask = { type: "rectangle" | "ellipse" } | { type: "polygon"; points: readonly Point[] }
export type Region = { bounds: Bounds; mask: Mask; clipBounds?: Bounds }

/** Image rectangle before the slot mask, matching CSS object-fit and object-position. */
export function fitImage(
  intrinsic: { width: number; height: number },
  slot: Bounds,
  fit: "cover" | "contain",
  position: { x: number; y: number },
): Bounds {
  const scale = (fit === "cover" ? Math.max : Math.min)(
    slot.width / intrinsic.width, slot.height / intrinsic.height,
  )
  const width = intrinsic.width * scale
  const height = intrinsic.height * scale
  return {
    x: slot.x + (slot.width - width) * position.x,
    y: slot.y + (slot.height - height) * position.y,
    width, height,
  }
}

export function intersect(a: Bounds, b: Bounds): Bounds | null {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  const width = Math.min(a.x + a.width, b.x + b.width) - x
  const height = Math.min(a.y + a.height, b.y + b.height) - y
  return width > 0 && height > 0 ? { x, y, width, height } : null
}

function corners({ x, y, width, height }: Bounds): Point[] {
  return [[x, y], [x + width, y], [x + width, y + height], [x, y + height]]
}

function cross(a: Point, b: Point, p: Point) {
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
}

/** The supplied polygon masks are convex. Validate that assumption at the parser boundary. */
export function isConvexPolygon(points: readonly Point[]) {
  if (points.length < 3) return false
  const winding = Math.sign(points.reduce((area, p, i) => {
    const next = points[(i + 1) % points.length]
    return area + p[0] * next[1] - p[1] * next[0]
  }, 0))
  return winding !== 0 && points.every((p, i) =>
    points.every((q) => winding * cross(p, points[(i + 1) % points.length], q) >= -1e-6))
}

function contains(region: Region, [x, y]: Point) {
  const { bounds: { x: left, y: top, width, height }, mask } = region
  if (mask.type === "ellipse") return ((x - left) / width * 2 - 1) ** 2 + ((y - top) / height * 2 - 1) ** 2 <= 1
  if (mask.type === "polygon") {
    const turns = mask.points.map((p, i) => cross(p, mask.points[(i + 1) % mask.points.length], [x - left, y - top]))
    return turns.every((v) => v >= -1e-6) || turns.every((v) => v <= 1e-6)
  }
  return x >= left && y >= top && x <= left + width && y <= top + height
}

function overlaps(region: Region, box: Bounds) {
  if (region.clipBounds) {
    const clipped = intersect(region.clipBounds, box)
    if (!clipped) return false
    box = clipped
  }
  if (!intersect(region.bounds, box)) return false
  const { bounds, mask } = region
  if (mask.type === "ellipse") {
    const x = Math.max(box.x, Math.min(box.x + box.width, bounds.x + bounds.width / 2))
    const y = Math.max(box.y, Math.min(box.y + box.height, bounds.y + bounds.height / 2))
    return contains(region, [x, y])
  }
  if (mask.type === "polygon") {
    const points = mask.points
    const local = corners(box).map(([x, y]): Point => [x - bounds.x, y - bounds.y])
    // Separate on any polygon edge or on a box axis.
    for (const axis of [0, 1] as const) {
      const values = points.map((point) => point[axis])
      const boxValues = local.map((point) => point[axis])
      if (Math.max(...values) <= Math.min(...boxValues) || Math.min(...values) >= Math.max(...boxValues)) return false
    }
    return points.every((p, i) => {
      const next = points[(i + 1) % points.length]
      const interior = points.map((q) => cross(p, next, q)).find((value) => Math.abs(value) > 1e-6)
      return !interior || !local.every((q) => Math.sign(interior) * cross(p, next, q) <= 0)
    })
  }
  return true
}

/** Conservative grid estimate. A whole cell must fit inside the mask and avoid protected shapes. */
export function estimateSafeZone(region: Region, visible: Bounds | null, protectedAreas: readonly Region[]): Bounds | null {
  if (!visible) return null
  const cells = 20
  const dx = visible.width / cells
  const dy = visible.height / cells
  const box = (x: number, y: number, width: number, height: number): Bounds => ({
    x: visible.x + x * dx, y: visible.y + y * dy, width: width * dx, height: height * dy,
  })
  const allowed = Array.from({ length: cells }, (_, y) => Array.from({ length: cells }, (_, x) => {
    const cell = box(x, y, 1, 1)
    return corners(cell).every((point) => contains(region, point)) &&
      protectedAreas.every((area) => !overlaps(area, cell))
  }))

  let best: Bounds | null = null
  let bestArea = 0
  for (let top = 0; top < cells; top++) {
    const columns = Array<boolean>(cells).fill(true)
    for (let bottom = top; bottom < cells; bottom++) {
      let run = 0
      for (let x = 0; x < cells; x++) {
        columns[x] &&= allowed[bottom][x]
        run = columns[x] ? run + 1 : 0
        const height = bottom - top + 1
        if (run * height > bestArea) {
          bestArea = run * height
          best = box(x - run + 1, top, run, height)
        }
      }
    }
  }
  return best
}
