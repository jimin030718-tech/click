"use client"

// 최종 템플릿(templates/final) 하나를 포스터로 그립니다.
// - contentLayers 순서(아래 → 위)대로 그립니다. 회색 가이드 상자(guides)는 contentLayers에 없어서 나오지 않습니다.
// - 모든 위치·크기는 포스터 대비 %(글자 크기는 cqw)라서 작은 카드와 큰 화면, 저장 파일이 같은 모습입니다.
// - 사진: cover + 마스크(사각형·타원·다각형). 로고: contain. 사진·로고가 없으면 그 칸은 비웁니다.
//   showEmptySlotHint 가 true(편집 화면)일 때만 빈 사진 칸에 "사진 넣기" 안내를 보여줍니다.
// - 글자: 줄바꿈 → 최소 60%까지 자동 축소 → 그래도 넘치면 아래로 늘어납니다.

import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react"
import type { SemanticPosterTemplate } from "@/templates/final/parsePosterTemplate"
import {
  MIN_TEXT_SCALE,
  TEXT_LINE_HEIGHT,
  TEXT_SCALE_STEP,
  DEFAULT_TEXT_OVERRIDE,
  decorationColor,
  fontSizeCqw,
  joinFieldValues,
  maskToClipPath,
  resolveFont,
  sameBounds,
  textAlign,
  textColor,
  toLocalPercentBox,
  toPercentBox,
  type FinalPalette,
  type FinalTextOverride,
  type FinalTextValues,
} from "@/components/editor/final/finalPosterStyle"
import styles from "./FinalPosterArtwork.module.css"

type Layer = SemanticPosterTemplate["contentLayers"][number]

export type FinalPosterArtworkProps = {
  template: SemanticPosterTemplate
  palette: FinalPalette
  fontCombinationId: string
  /** 역할(title, subtitle, price …)별 글자 */
  textValues: FinalTextValues
  /** 글자칸(노드 id)별 글자. 있으면 textValues 보다 먼저 씁니다. */
  nodeTextValues?: Record<string, string>
  /** 사진 칸 순서(template.imageSlots 순서)대로 사진 주소 */
  photoSrcs?: readonly string[]
  logoSrc?: string
  showEmptySlotHint?: boolean
  className?: string
  posterRef?: (node: HTMLDivElement | null) => void
  /** 편집기에서 바꾼 글자칸별 위치·크기·색·글꼴·정렬 */
  textOverrides?: Record<string, FinalTextOverride>
  /** 편집기(4단계)일 때만 true: 글자 클릭 선택, 이동 핸들, 캔버스에서 바로 고치기 */
  editable?: boolean
  selectedTextId?: string | null
  onSelectText?: (nodeId: string) => void
  /** 캔버스에서 바로 고친 글자 (역할이 하나인 칸만. "가격 · 기간"처럼 묶인 칸은 패널에서 고칩니다) */
  onTextInput?: (nodeId: string, value: string) => void
}

export function FinalPosterArtwork({
  template,
  palette,
  fontCombinationId,
  textValues,
  nodeTextValues,
  photoSrcs,
  logoSrc,
  showEmptySlotHint,
  className,
  posterRef,
  textOverrides,
  editable,
  selectedTextId,
  onSelectText,
  onTextInput,
}: FinalPosterArtworkProps) {
  const { canvas } = template
  const imageIndex = new Map(template.imageSlots.map((slot, index) => [slot.slotId, index]))
  const textById = new Map(template.texts.map((text) => [text.node.id, text]))
  const logoIds = new Set(template.logoSlots.map((slot) => slot.slotId))

  const renderLayer = (layer: Layer): ReactNode => {
    const id = layer.node.id
    if (id === template.root.id) return null

    if (layer.kind === "image") {
      const index = imageIndex.get(id)
      const slot = index === undefined
        ? template.logoSlots.find((item) => item.slotId === id)
        : template.imageSlots[index]
      if (!slot) return null
      const isLogo = logoIds.has(id)
      const src = isLogo ? logoSrc : index === undefined ? "" : photoSrcs?.[index]
      if (!src && !(showEmptySlotHint && !isLogo)) return null
      return (
        <div
          key={id}
          className={styles.slot}
          data-slot-id={id}
          data-slot-kind={isLogo ? "logo" : "photo"}
          style={{ ...toPercentBox(slot.bounds, canvas), clipPath: maskToClipPath(slot.mask, slot.bounds) }}
        >
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt=""
              draggable={false}
              className={styles.slotImage}
              style={{
                objectFit: slot.fit,
                objectPosition: `${slot.position.x * 100}% ${slot.position.y * 100}%`,
              }}
            />
          ) : (
            <span className={styles.emptySlot} style={{ "--hint-ink": palette.main } as CSSProperties}>
              사진 넣기
            </span>
          )}
        </div>
      )
    }

    if (layer.kind === "text") {
      const text = textById.get(id)
      if (!text) return null
      const value = nodeTextValues?.[id] ?? joinFieldValues(text.fields, textValues)
      if (!value) return null
      const node = layer.node as Layer["node"] & { fontSize?: number }
      const override = { ...DEFAULT_TEXT_OVERRIDE, ...textOverrides?.[id] }
      const font = resolveFont(text.fields, override.font ?? fontCombinationId)
      const align = override.align ?? textAlign(layer.node.textAlignHorizontal)
      const box = toPercentBox(layer.bounds, canvas)
      return (
        <FinalText
          key={id}
          nodeId={id}
          value={value}
          box={layer.bounds}
          canvasHeight={canvas.height}
          // 옮긴 거리(cqw/cqh)는 바깥 틀(shell)에, 크기(%)는 글자에 transform 으로 적용합니다.
          // (react-moveable 은 글자 transform 안의 cqw·cqh 단위를 px 로 잘못 읽어서, 크기 조절 때 위치가 튑니다.
          //  이동을 바깥 틀로 빼면 Moveable 은 글자의 scale 만 읽고, 틀의 이동은 브라우저가 계산한 px 로 정확히 압니다.)
          // 줄바꿈·자동 맞춤은 원래 상자 기준 그대로입니다.
          shellStyle={{
            ...box,
            height: undefined,
            minHeight: box.height,
            transform: override.x || override.y ? `translate3d(${override.x}cqw, ${override.y}cqh, 0)` : undefined,
          }}
          style={{
            color: override.color ?? textColor(template, layer, palette),
            fontFamily: font.family,
            fontWeight: font.weight,
            textAlign: align,
            lineHeight: TEXT_LINE_HEIGHT,
            transform: override.size !== 100 ? `scale(${override.size / 100})` : undefined,
            transformOrigin: align === "left" ? "left top" : align === "right" ? "right top" : "center top",
          }}
          baseSizeCqw={fontSizeCqw(node.fontSize, canvas)}
          editable={editable}
          selected={editable && selectedTextId === id}
          onSelect={onSelectText}
          // 역할이 하나인 칸만 캔버스에서 바로 고칩니다.
          onInput={text.fields.length === 1 ? onTextInput : undefined}
        />
      )
    }

    // 장식 도형 (예: 경민 확장형의 타원, 한솔의 넓은 받침판)
    const color = decorationColor(layer, palette)
    if (!color) return null
    const radius = (layer.node as Layer["node"] & { cornerRadius?: number }).cornerRadius
    return (
      <div
        key={id}
        className={styles.decoration}
        data-node-id={id}
        style={{
          ...toPercentBox(layer.bounds, canvas),
          background: color,
          borderRadius: layer.node.type === "ELLIPSE"
            ? "50%"
            : radius ? `${(radius / canvas.width) * 100}cqw` : undefined,
        }}
      />
    )
  }

  // 조상 프레임이 포스터보다 작게 자르는 경우에만 감싸서 자릅니다. (지금 16개는 모두 포스터 전체)
  const renderClipped = (layer: Layer) => {
    const content = renderLayer(layer)
    if (!content || !layer.clipBounds || sameBounds(layer.clipBounds, canvas)) return content
    return (
      <div key={`clip-${layer.node.id}`} className={styles.clip} style={toPercentBox(layer.clipBounds, canvas)}>
        <div className={styles.clipInner} style={toLocalPercentBox(canvas, layer.clipBounds)}>
          {content}
        </div>
      </div>
    )
  }

  return (
    <div
      ref={posterRef}
      className={`${styles.poster} ${className ?? ""}`}
      data-template-id={template.id}
      style={{
        aspectRatio: `${canvas.width} / ${canvas.height}`,
        background: palette.background,
      }}
    >
      {template.contentLayers.map(renderClipped)}
    </div>
  )
}

// 글자 한 칸. 상자 높이를 넘으면 글자를 조금씩 줄이고(최소 60%), 그래도 넘치면 아래로 늘어납니다.
// 편집기에서는 (예전 PosterArtwork 와 같은 방식으로)
// - data-text = 노드 id: PosterMoveable 이 움직일 글자를 찾는 이름표
// - data-text-drag: 이동 손잡이·테두리 묶음 (바깥 틀 안에 있어서 글자와 같이 움직임)
// - 역할이 하나인 칸은 클릭해서 바로 고치고, 다른 곳을 누르면 저장됩니다.
function FinalText({
  nodeId,
  value,
  box,
  canvasHeight,
  shellStyle,
  style,
  baseSizeCqw,
  editable,
  selected,
  onSelect,
  onInput,
}: {
  nodeId: string
  value: string
  box: { height: number }
  canvasHeight: number
  shellStyle: CSSProperties
  style: CSSProperties
  baseSizeCqw: number
  editable?: boolean
  selected?: boolean
  onSelect?: (nodeId: string) => void
  onInput?: (nodeId: string, value: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const element = ref.current
    const poster = element?.closest<HTMLElement>("[data-template-id]")
    if (!element || !poster) return
    let cancelled = false

    const fit = () => {
      if (cancelled) return
      const limit = (poster.clientHeight * box.height) / canvasHeight
      if (!limit) return
      let scale = 1
      element.style.fontSize = `${baseSizeCqw}cqw`
      // 1px 정도는 반올림 차이로 봐줍니다.
      while (element.scrollHeight > limit + 1 && scale - TEXT_SCALE_STEP >= MIN_TEXT_SCALE - 1e-6) {
        scale -= TEXT_SCALE_STEP
        element.style.fontSize = `${baseSizeCqw * scale}cqw`
      }
      element.dataset.textScale = scale.toFixed(2)
    }

    fit()
    // 웹폰트가 늦게 도착하면 글자 너비가 바뀌어서 다시 맞춥니다.
    document.fonts?.ready.then(fit)
    // 포스터 크기가 바뀌면(창 크기 변경 등) 다시 맞춥니다.
    const observer = new ResizeObserver(fit)
    observer.observe(poster)
    return () => {
      cancelled = true
      observer.disconnect()
    }
  }, [value, baseSizeCqw, box.height, canvasHeight, style.fontFamily, style.fontWeight])

  const inline = Boolean(editable && onInput)

  return (
    <div className={styles.textShell} style={shellStyle}>
      <div
        ref={ref}
        className={`${styles.text} ${editable ? "editable-text" : ""} ${selected ? "selected" : ""}`}
        data-node-id={nodeId}
        data-text={editable ? nodeId : undefined}
        style={{ ...style, fontSize: `${baseSizeCqw}cqw`, cursor: editable && !inline ? "pointer" : undefined }}
        role={editable ? "textbox" : undefined}
        tabIndex={editable ? 0 : undefined}
        contentEditable={inline}
        suppressContentEditableWarning
        onClick={editable ? () => onSelect?.(nodeId) : undefined}
        onFocus={editable ? () => onSelect?.(nodeId) : undefined}
        onBlur={inline ? (event) => onInput?.(nodeId, event.currentTarget.textContent ?? "") : undefined}
      >
        {value}
      </div>
      {selected && (
        <span
          data-text-drag={nodeId}
          contentEditable={false}
          // 바깥 틀과 같이 움직이므로 따로 옮기지 않습니다.
          className={styles.dragGroup}
        >
          <i className="text-drag-handle" aria-label="글자 상자 이동" />
          {["top", "right", "bottom", "left"].map((edge) => (
            <i className={`text-drag-edge edge-${edge}`} aria-hidden="true" key={edge} />
          ))}
        </span>
      )}
    </div>
  )
}
