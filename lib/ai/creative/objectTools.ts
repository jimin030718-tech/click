import type { Part } from "./ObjectCanvas"

export const MAX_PARTS = 12
export const sourceId = (id: string) => id.replace(/_copy_[1-9]\d?$/, "")
export const isCopy = (id: string) => id !== sourceId(id)
export const labelFor = (p: Part) => isCopy(p.id) ? p.name + " 복사본 " + p.id.split("_").at(-1) : p.name

// 복제본도 서버가 보관한 같은 원본을 참조한다. 이미지 주소나 좌표 상자는 클라이언트에서 받지 않는다.
export function duplicate(parts: Part[], part: Part) {
  if (parts.length >= MAX_PARTS || part.id === "background" || part.locked) return
  const id = sourceId(part.id)
  let n = 1
  while (parts.some(p => p.id === id + "_copy_" + n)) n++
  return {
    ...part,
    id: id + "_copy_" + n,
    visible: true,
    dx: part.dx + (part.x + part.w / 2 + part.dx / 100 > 0.95 ? -3 : 3),
    dy: part.dy + (part.y + part.h / 2 + part.dy / 100 > 0.95 ? -3 : 3),
  }
}

export function reorder(parts: Part[], part: Part, delta: number) {
  const index = parts.indexOf(part)
  if (index < 1 || part.locked) return parts
  const result = parts.slice()
  result.splice(index, 1)
  result.splice(Math.max(1, Math.min(index + delta, result.length)), 0, part)
  return result
}

export function offsetBy(p: Part, dx: number, dy: number, frame: { width: number; height: number }) {
  const shift = (value: number, pixels: number, length: number) =>
    Math.max(-100, Math.min(100, value + 100 * pixels / length))
  return { dx: shift(p.dx, dx, frame.width), dy: shift(p.dy, dy, frame.height) }
}

export function pristine(parts: Part[], originals: Part[]) {
  return parts.length === originals.length && parts.every((p, i) =>
    p.id === originals[i].id && p.visible && p.opacity === 1 && !p.edit && !p.tint &&
    p.dx === 0 && p.dy === 0 && p.angle % 360 === 0 && p.size === 100)
}

// 단일 지시만 로컬 수정한다. 혼합되거나 모호한 요청을 임의로 잘라 적용하지 않는다.
export function localChange(p: Part, text: string, frame: { width: number; height: number }): Partial<Part> | null {
  const command = text.trim().replace(/[.!]+$/, "").replace(/\s+/g, "")
  const move = /^(위|아래|왼쪽|오른쪽)(?:으로|로)?(\d{1,4})?(?:px|픽셀)?(?:이동|옮겨|움직여)?(?:해줘|줘|주세요)?$/.exec(command)
  if (move) {
    const step = Number(move[2] ?? 10)
    return offsetBy(p, move[1] === "왼쪽" ? -step : move[1] === "오른쪽" ? step : 0,
      move[1] === "위" ? -step : move[1] === "아래" ? step : 0, frame)
  }
  if (/^(가운데|중앙)(?:로|으로)?(?:정렬|이동|옮겨)?(?:해줘|줘)?$/.test(command))
    return { dx: (0.5 - p.x - p.w / 2) * 100, dy: (0.5 - p.y - p.h / 2) * 100 }
  const scale = /^(\d{1,3})%(크게|작게|확대|축소)(?:해줘|해주세요)?$/.exec(command)
  if (scale) {
    const amount = Number(scale[1]) * (["작게", "축소"].includes(scale[2]) ? -1 : 1)
    const size = Math.round(p.size * (1 + amount / 100))
    if (size >= 50 && size <= 180) return { size }
  }
  const rotate = /^(-?\d{1,3})도(?:회전|돌려)(?:해줘|줘)?$/.exec(command)
  if (rotate) return { angle: (p.angle + Number(rotate[1])) % 360 }
  const color = /^(#[0-9a-fA-F]{6}|빨간색|빨강|파란색|흰색|검은색|노란색)(?:으로|로)?(?:바꿔줘|바꿔|변경|칠해줘)?$/.exec(command)
  if (color) {
    const colors: Record<string, string> = { 빨간색: "#ff0000", 빨강: "#ff0000", 파란색: "#0000ff", 흰색: "#ffffff", 검은색: "#000000", 노란색: "#ffff00" }
    return { tint: colors[color[1]] ?? color[1] }
  }
  if (/^(숨겨줘|숨기기|숨김)$/.test(command)) return { visible: false }
  return null
}
