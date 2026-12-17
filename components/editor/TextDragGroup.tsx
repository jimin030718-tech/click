"use client"

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react"

// 고른 글자의 이동 손잡이(위쪽 알약) + 네 테두리 묶음. 예전 템플릿(PosterArtwork)과
// 최종 템플릿(FinalPosterArtwork)이 같이 씁니다.
// - 실제 드래그는 PosterMoveable(react-moveable)이 data-text-drag 이름표로 이 묶음을 찾아서 처리합니다.
// - 묶음은 글자와 같은 바깥 틀(shell) 안에 있어서, 글자를 옮기면 같이 따라갑니다.
// - 글자 크기(scale)를 바꾸면 묶음도 커진 글자 상자에 맞춥니다.
//   묶음 자체에 scale 을 걸면 손잡이 모양까지 커지거나 작아지므로, 글자 상자를 재서 위치·크기(px)로 맞춥니다.
// - 묶음은 클릭을 통과시키고(pointer-events: none) 손잡이·테두리만 잡혀서,
//   글자를 클릭하면 지금처럼 글자 수정이 됩니다.
// - 손잡이는 글자를 가리지 않게 글자 상자 바깥 위쪽에 둡니다.
//   다만 포스터 맨 위에 붙은 글자는 바깥에 두면 포스터 밖으로 나가 잘리므로 안쪽에 둡니다.

// 손잡이를 바깥(위쪽)에 둘 때 필요한 여유 (px): 손잡이 높이 + 테두리 + 약간
const HANDLE_ROOM_PX = 18

type Box = { left: number; top: number; width: number; height: number }

type Props = {
  /** 글자의 data-text 값 (같은 바깥 틀 안에서 글자를 찾을 때 씀) */
  id: string
  /** 글자에 걸린 크기 배율 (가로, 세로). 예전 템플릿은 가로 늘이기(width)도 곱해서 넘깁니다. */
  scaleX: number
  scaleY: number
  /** 크기 기준점(transform-origin) 위치: 0 = 왼쪽/위, 0.5 = 가운데, 1 = 오른쪽/아래 */
  originX: number
  originY: number
}

const sameBox = (a: Box | null, b: Box) =>
  Boolean(a) &&
  Math.abs(a!.left - b.left) < 0.5 &&
  Math.abs(a!.top - b.top) < 0.5 &&
  Math.abs(a!.width - b.width) < 0.5 &&
  Math.abs(a!.height - b.height) < 0.5

export function TextDragGroup({ id, scaleX, scaleY, originX, originY }: Props) {
  const groupRef = useRef<HTMLSpanElement>(null)
  const [box, setBox] = useState<Box | null>(null)
  const [inside, setInside] = useState(false)

  // 글자 상자(크기 조절 전 원래 상자)를 재서, 크기 배율·기준점만큼 늘이거나 줄인 상자를 구합니다.
  const measure = () => {
    const group = groupRef.current
    const text = group?.parentElement?.querySelector<HTMLElement>(`[data-text="${CSS.escape(id)}"]`)
    if (!group || !text) return
    const next: Box = {
      left: text.offsetLeft + originX * (1 - scaleX) * text.offsetWidth,
      top: text.offsetTop + originY * (1 - scaleY) * text.offsetHeight,
      width: text.offsetWidth * scaleX,
      height: text.offsetHeight * scaleY,
    }
    setBox((current) => (sameBox(current, next) ? current : next))
  }

  // 그릴 때마다(글자를 옮기거나 키우거나 내용을 바꿀 때마다) 다시 맞춥니다.
  useLayoutEffect(() => {
    measure()
    // 손잡이 자리: 포스터 위쪽 끝과 너무 가까우면 안쪽에 둡니다.
    const group = groupRef.current
    const frame = group?.closest<HTMLElement>(".canvas-poster") ?? group?.closest<HTMLElement>("[data-template-id]")
    if (!group || !frame) return
    const next = group.getBoundingClientRect().top - frame.getBoundingClientRect().top < HANDLE_ROOM_PX
    if (next !== inside) setInside(next)
  })

  // 웹폰트가 늦게 오거나 자동 맞춤으로 글자 상자가 바뀌어도 따라갑니다.
  useLayoutEffect(() => {
    const text = groupRef.current?.parentElement?.querySelector<HTMLElement>(`[data-text="${CSS.escape(id)}"]`)
    if (!text) return
    const observer = new ResizeObserver(() => measure())
    observer.observe(text)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const style: CSSProperties = {
    position: "absolute",
    zIndex: 5,
    pointerEvents: "none",
    // 재기 전(처음 한 번)에는 바깥 틀 전체를 씁니다.
    ...(box
      ? { left: box.left, top: box.top, width: box.width, height: box.height }
      : { inset: 0 }),
  }

  return (
    <span ref={groupRef} data-text-drag={id} contentEditable={false} style={style}>
      <i
        className={`text-drag-handle ${inside ? "inside" : ""}`}
        aria-label="글자 상자 이동"
        style={{ pointerEvents: "auto" }}
      />
      {["top", "right", "bottom", "left"].map((edge) => (
        <i
          className={`text-drag-edge edge-${edge}`}
          aria-hidden="true"
          key={edge}
          style={{ pointerEvents: "auto" }}
        />
      ))}
    </span>
  )
}
