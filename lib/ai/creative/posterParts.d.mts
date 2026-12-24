type Bytes = Buffer<ArrayBufferLike>
export type SeparatedPart = {
  id: string
  name: string
  src: string
  x: number
  y: number
  w: number
  h: number
  opacity: number
  visible: boolean
  angle: number
  size: number
  dx: number
  dy: number
}
export function posterParts(copy: string, logo: unknown): { id: string; name: string; description: string }[]
export function separatePoster(
  io: null,
  base: { data: Bytes; copy: string; logo: unknown; layerWidth?: number; layerHeight?: number },
  usage: Record<string, unknown>,
  save: (file: string, value: unknown) => void,
  cached: Bytes[],
): Promise<SeparatedPart[]>
