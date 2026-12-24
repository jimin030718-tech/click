"use client"
import { useEffect, useRef, useState } from "react"
import s from "./poster.module.css"

const paths = {
  arrow: "M4 12h16m-6-6 6 6-6 6",
  back: "M20 12H4m6-6-6 6 6 6",
  photo:
    "M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM3 16l5-5 5 5 3-3 5 5M16 8a1 1 0 1 0 .01 0",
  logo: "M12 3 3 8l9 5 9-5-9-5ZM3 12l9 5 9-5M3 16l9 5 9-5",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  close: "M6 6l12 12M6 18 18 6",
  undo: "M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  select:
    "M4 8V4h4m3 0h2m3 0h4v4m0 3v2M4 11v2m0 3v4h4m3 0h2M13 13l8 3-4 1-1 4-3-8Z",
  compare: "M12 2v20M9 5H4v14h5M15 5h5v14h-5",
  check: "m4 12 5 5L20 6",
  next: "m9 6 6 6-6 6",
  prev: "m15 6-6 6 6 6",
  idea: "M9 18c0-4-4-4-4-9a7 7 0 1 1 14 0c0 5-4 5-4 9Zm1 3h4",
  fit: "M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5",
}
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={paths[name]} />
    </svg>
  )
}
export type Rect = Record<"x" | "y" | "width" | "height", number>
export type Frame = {
  id: string
  width: number
  height: number
  rect?: Rect
  expected?: string
  validation?: { changedOutsideMaskPixelCount: number }
  // 있으면 가격 영역 수정(경로 B) 결과입니다. 독립 객체가 아닙니다.
  report?: import("./TextPanel").TextReport
  // 완성된 그림에서 잰 가격 크기·대비 검사 (Phase 11D)
  price?: { status: "pass" | "warn" | "human" | "none"; messages: string[] }
  url: string
}

export function PosterCanvas({
  frame,
  box,
  change,
  locked,
  comparing,
  canSelect,
  label,
}: {
  frame: Frame
  box?: Rect
  change: (b?: Rect) => void
  locked: boolean
  comparing: boolean
  canSelect: boolean
  /** 그림 위에 늘 보이는 이름표 */
  label?: string
}) {
  const [zoom, setZoom] = useState(1),
    [drawing, setDrawing] = useState(false)
  const area = useRef<HTMLDivElement>(null),
    paper = useRef<HTMLDivElement>(null)
  const drag = useRef<{
    x: number
    y: number
    id: number
    previous?: Rect
  } | null>(null)
  const selectable = canSelect && !comparing && !locked
  const active = drawing && selectable
  const ratio = frame.width / frame.height
  useEffect(() => {
    const a = area.current!
    function fit() {
      const inset = parseFloat(getComputedStyle(a).paddingLeft) * 2
      a.style.setProperty(
        "--fit",
        Math.floor(
          Math.min(a.clientWidth - inset, (a.clientHeight - inset) * ratio),
        ) + "px",
      )
    }
    fit()
    const resize = new ResizeObserver(fit)
    resize.observe(a)
    return () => resize.disconnect()
  }, [ratio])
  useEffect(() => {
    if (!selectable) setDrawing(false)
  }, [selectable])
  function magnify(next: number) {
    const a = area.current!,
      r = paper.current!.getBoundingClientRect(),
      p = a.getBoundingClientRect()
    const x = (p.left + a.clientWidth / 2 - r.left) / r.width,
      y = (p.top + a.clientHeight / 2 - r.top) / r.height
    setZoom(next)
    requestAnimationFrame(() => {
      const page = paper.current
      if (page) {
        const padding = parseFloat(getComputedStyle(a).paddingLeft)
        a.scrollLeft = page.clientWidth * x + padding - a.clientWidth / 2
        a.scrollTop = page.clientHeight * y + padding - a.clientHeight / 2
      }
    })
  }
  function point(e: React.PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    return {
      x: Math.round(
        Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * frame.width,
      ),
      y: Math.round(
        Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * frame.height,
      ),
    }
  }
  function move(e: React.PointerEvent<HTMLDivElement>) {
    const a = drag.current
    if (!active || !a || a.id !== e.pointerId) return
    const b = point(e),
      width = Math.abs(b.x - a.x),
      height = Math.abs(b.y - a.y)
    change(
      width && height
        ? { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width, height }
        : undefined,
    )
  }
  function cancel() {
    if (drag.current) change(drag.current.previous)
    drag.current = null
    setDrawing(false)
  }
  return (
    <section
      className={s.canvas}
      aria-label="포스터 미리보기"
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel()
      }}
    >
      <div
        className={s.viewport}
        ref={area}
        tabIndex={0}
        aria-label="확대한 포스터는 스크롤로 이동할 수 있습니다"
      >
        <div
          ref={paper}
          data-paper
          className={s.paper}
          style={{
            width: "calc(var(--fit) * " + zoom + ")",
            aspectRatio: String(ratio),
            touchAction: active ? "none" : "auto",
            cursor: active ? "crosshair" : "auto",
          }}
          onPointerDown={(e) => {
            if (!active || e.button !== 0 || !e.isPrimary) return
            drag.current = { ...point(e), id: e.pointerId, previous: box }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={move}
          onPointerUp={(e) => {
            if (drag.current?.id === e.pointerId) {
              move(e)
              drag.current = null
              setDrawing(false)
            }
          }}
          onPointerCancel={cancel}
        >
          <img alt="포스터 미리보기" src={frame.url} draggable={false} />
          {box && selectable && (
            <span
              data-mask
              className={s.mask}
              style={{
                left: (box.x / frame.width) * 100 + "%",
                top: (box.y / frame.height) * 100 + "%",
                width: (box.width / frame.width) * 100 + "%",
                height: (box.height / frame.height) * 100 + "%",
              }}
            />
          )}
        </div>
      </div>
      {(active || comparing) && (
        <span className={s.float} role="status">
          {active ? "바꿀 부분을 드래그하세요" : "원본 보는 중"}
        </span>
      )}
      {label && <span className={s.tag}>{label}</span>}
      <div className={s.tools}>
        <button
          aria-label="축소"
          disabled={zoom <= 1}
          onClick={() => magnify(zoom - 0.5)}
        >
          <Icon name="minus" />
        </button>
        <button
          aria-label="화면에 맞추기"
          title="화면에 맞추기"
          onClick={() => magnify(1)}
        >
          {zoom * 100}%
        </button>
        <button
          aria-label="확대"
          disabled={zoom >= 4}
          onClick={() => magnify(zoom + 0.5)}
        >
          <Icon name="plus" />
        </button>
        {selectable && (
          <>
            <i />
            <button
              aria-pressed={active}
              onClick={() => (active ? cancel() : setDrawing(true))}
            >
              <Icon name="select" />
              {active ? "선택 취소" : box ? "다시 선택" : "영역 선택"}
            </button>
            {box && !active && (
              <button aria-label="선택 해제" onClick={() => change()}>
                <Icon name="close" />
              </button>
            )}
          </>
        )}
      </div>
    </section>
  )
}
