// 분리 직후와 비교해 무엇이 바뀌었는지. 서버가 그리는 방법과 편집 화면이 보여 주는 방법을 같은 기준으로 고릅니다.
type State = {
  id: string
  dx: number
  dy: number
  size: number
  angle: number
  opacity: number
  visible: boolean
  tint?: string
  edit?: string
}

/** none: 그대로, text: 상품명·가격 글자만 새로 만듦, other: 그 밖의 변화. 잠금은 그림에 영향이 없어 보지 않습니다. */
export function sceneChange(parts: State[], originals: { id: string }[]): "none" | "text" | "other" {
  const inPlace =
    parts.length === originals.length &&
    parts.every((p, i) =>
      p.id === originals[i].id && p.visible && !p.tint && p.size === 100 && p.opacity === 1 &&
      !p.dx && !p.dy && p.angle % 360 === 0)
  if (!inPlace) return "other"
  const edited = parts.filter((p) => p.edit !== undefined)
  if (!edited.length) return "none"
  return edited.every((p) => p.id === "title" || p.id === "price") ? "text" : "other"
}
