import type { SeparatedPart } from "./posterParts.mjs"
type Bytes = Buffer<ArrayBufferLike>
export function renderScene(
  parts: SeparatedPart[],
  width: number,
  height: number,
): Promise<{ image: Bytes; boxes: Record<string, { x: number; y: number; width: number; height: number }> }>
export function placePart(
  part: SeparatedPart,
  width: number,
  height: number,
): Promise<{ box: { x: number; y: number; width: number; height: number }; data: Bytes } | null>
