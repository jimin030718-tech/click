import type { profiles } from "./profiles"
type Reference = typeof profiles[number]
type Block = { id: string, role: string, text: string }
type Position = {
  id: string
  x: number
  y: number
  w: number
  h: number
  size: number
}
export type Direction = { reference: string, positions: Position[] }
export const directionPrompt =
  "허용된 레퍼런스 ID를 고르고 제공된 블록과 상품 사진 ID만 한 번씩 배치한다. 상품명을 제목으로, 가격을 독립 요소로 표시한다. 600×840에서 사방 여백은 36 이상이다. 문구, 이미지 주소, 스타일 코드를 반환하지 않는다."
export function designContext(
  blocks: Block[],
  photos: { id: string, ratio: number, role: string }[],
  references: Reference[],
) {
  return {
    blocks: blocks.map(({ id, role, text }) => ({ id, role, text })),
    photos: photos
      .filter((p) => p.role === "food")
      .map(({ id, ratio }) => ({ id, ratio })),
    references: references.map(
      ({ id, version, rule, margin, subject, ratio, approved }) => ({
        id,
        version,
        rule,
        margin,
        subject,
        ratio,
        approved,
      }),
    ),
  }
}

// The model can suggest geometry only. Validate before looking up any display text.
export function materialize(
  context: ReturnType<typeof designContext>,
  proposal: Direction,
) {
  const elements = [
    ...context.blocks,
    ...context.photos.map((p) => ({ id: p.id, text: "", role: "photo" })),
  ]
  if (
    !proposal ||
    Object.keys(proposal).sort().join() !== "positions,reference" ||
    !context.references.some((r) => r.id === proposal.reference) ||
    !Array.isArray(proposal.positions) ||
    proposal.positions.length !== elements.length
  )
    throw Error("direction")
  return elements.map((element) => {
    const box = proposal.positions.find((p) => p?.id === element.id)
    if (
      !box ||
      Object.keys(box).sort().join() !== "h,id,size,w,x,y" ||
      ![box.x, box.y, box.w, box.h, box.size].every(Number.isFinite) ||
      box.x < 36 ||
      box.y < 36 ||
      box.w <= 0 ||
      box.h <= 0 ||
      box.x + box.w > 564 ||
      box.y + box.h > 804 ||
      (element.role === "photo"
        ? box.size !== 0
        : box.size < 18 || box.size > 120) ||
      proposal.positions.some(
        (p) =>
          p !== box &&
          p.x < box.x + box.w &&
          box.x < p.x + p.w &&
          p.y < box.y + box.h &&
          box.y < p.y + p.h,
      )
    )
      throw Error("geometry")
    return { ...box, ...element }
  })
}

export function productDirection(
  context: ReturnType<typeof designContext>,
  large = false,
): Direction {
  const photo = context.photos[0]
  const positions: Position[] = []
  const slot = (id: string, y: number, h: number, size: number) => {
    const b = context.blocks.find((v) => v.id === id)
    if (!b) return
    const fit = Math.floor(528 / (1.08 * Array.from(b.text).length))
    positions.push({
      id,
      x: 36,
      y,
      w: 528,
      h,
      size: Math.max(18, Math.min(size, fit)),
    })
  }
  slot("launch", photo ? 38 : 112, 48, 24)
  slot("product", photo ? 90 : 214, photo ? 120 : 168, photo ? 78 : 108)
  if (photo) {
    const h = large
      ? 400
      : Math.round(Math.max(320, Math.min(396, 420 / photo.ratio)))
    positions.push({
      id: photo.id,
      x: 36,
      w: 528,
      y: 218 + (400 - h) / 2,
      h,
      size: 0,
    })
  }
  slot("copy", photo ? 626 : 398, 62, 29)
  slot("amount", photo ? 700 : 554, photo ? 102 : 126, photo ? 54 : 66)
  return { reference: context.references[0].id, positions }
}
