import type { SeparatedPart } from "./posterParts.mjs"
type Bytes = Buffer<ArrayBufferLike>
export type TextId = "price" | "title" | "product" | "companion" | "decoration"
export type Box = Record<"x" | "y" | "w" | "h", number>
export type Verdict = "clear" | "suspected" | "unknown"
export type TextEditImage = Box & { id: string; src: string }
export type EditBase = {
  data?: Bytes
  copy: string
  layerWidth: number
  layerHeight: number
  parts: SeparatedPart[]
  edits?: Record<string, TextEditImage>
}
export type Scene = { version: number; parts: (SeparatedPart & { edit?: string })[]; before: unknown }
export type Wide = {
  box: Box
  align: "left" | "center" | "right"
  outside: boolean
  overlaps: { name: string; percent: number }[]
  preview: string
  key: string
}
export type Checked = {
  value: string
  previous: string | null
  /** 사용자가 고른 "같은 문구로 다시 만들기"인지 */
  redraw: boolean
  ghost: { verdict: Verdict }
  hiddenCrop: Bytes
  ratio: number
  wide: Wide | null
}
export const editable: Record<"price" | "title", { slot: string; name: string }>
export function styleRequest(value: unknown): boolean
export function parseScene(
  base: { parts: { id: string }[]; edits?: Record<string, { id: string }> },
  text: string,
): { version: number; parts: unknown[] }
export function readScene(base: EditBase, id: TextId, text: string): Promise<Scene>
export function inspectText(base: EditBase, id: TextId, value: string, scene?: Scene, options?: { redraw?: boolean }): Promise<Checked>
export function chooseBox(checked: Checked, fit: string, agreed: string): Wide | null
export function inspectReveal(
  base: EditBase,
): Promise<Record<string, { name: string; verdict: Verdict; image?: string }>>
export function textInput(part: SeparatedPart, boxWidth?: number): Promise<{ image: Bytes; ratio: string }>
export function textPrompt(id: TextId, value: string, previous: string | null, widened?: boolean, redraw?: boolean): string
export function placeText(options: {
  raw: Bytes
  base: EditBase
  id: TextId
  scene: Scene
  ratio: number
  wide: Pick<Wide, "box" | "align"> | null
}): Promise<{
  result: { image: Bytes; warnings: string[] }
  edit: TextEditImage
  difference: { changedInside: number; changedOutside: number }
  area: { x: number; y: number; width: number; height: number }
}>
export function ensureOnlyInside(difference: { changedInside: number; changedOutside: number }): void
