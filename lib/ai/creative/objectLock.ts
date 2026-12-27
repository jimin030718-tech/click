import type { Part } from "./ObjectCanvas"

// 배경과 잠근 조각은 옮기거나 지우거나 모양을 바꾸지 않는다. 잠금을 푸는 것만 따로 허용한다.
export const canEdit = (p?: Part): p is Part => !!p && p.id !== "background" && !p.locked

export const removePart = (parts: Part[], part?: Part) => canEdit(part) ? parts.filter(p => p !== part) : parts

/** 캔버스에서 끌거나 모서리로 바꾼 위치와 크기를 반영한다. 바꿀 수 없는 조각은 그대로 둔다. */
export const applyMoves = (parts: Part[], moves: Record<string, { x: number; y: number; size: number }>) =>
  parts.map(p => canEdit(p) && moves[p.id] ? { ...p, dx: moves[p.id].x, dy: moves[p.id].y, size: moves[p.id].size } : p)
