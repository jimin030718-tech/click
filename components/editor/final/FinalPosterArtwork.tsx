"use client"

// 최종 템플릿(templates/final) 하나를 포스터로 그립니다.
// - contentLayers 순서(아래 → 위)대로 그립니다. 회색 가이드 상자(guides)는 contentLayers에 없어서 나오지 않습니다.
// - 모든 위치·크기는 포스터 대비 %(글자 크기는 cqw)라서 작은 카드와 큰 화면, 저장 파일이 같은 모습입니다.
// - 사진: cover + 마스크(사각형·타원·다각형). 로고: contain. 사진·로고가 없으면 그 칸은 비웁니다.
//   showEmptySlotHint 가 true(편집 화면)일 때만 빈 사진 칸에 "사진 넣기" 안내를 보여줍니다.
// - 글자: 줄바꿈 → 최소 60%까지 자동 축소 → 그래도 넘치면 아래로 늘어납니다.

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import type { SemanticPosterTemplate } from "@/templates/final/parsePosterTemplate"
import {
  MIN_TEXT_SCALE,
  TEXT_LINE_HEIGHT,
  TEXT_SCALE_STEP,
  DEFAULT_LOGO_TRANSFORM,
  DEFAULT_TEXT_OVERRIDE,
  decorationColor,
  fontSizeCqw,
  joinFieldValues,
  maskToClipPath,
  photoPlacement,
  resolveFont,
  sameBounds,
  textAlign,
  textColor,
  toLocalPercentBox,
  toPercentBox,
  type FinalLogoTransform,
  type FinalPalette,
  type FinalPhotoTransform,
  type FinalTextOverride,
  type FinalTextValues,
} from "@/components/editor/final/finalPosterStyle"
import { TextDragGroup } from "@/components/editor/TextDragGroup"
import styles from "./FinalPosterArtwork.module.css"

type Layer = SemanticPosterTemplate["contentLayers"][number]
type ImageSlot = SemanticPosterTemplate["imageSlots"][number]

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
  /** 사진 칸 순서대로 위치·확대 (편집기에서 바꾼 값) */
  photoTransforms?: readonly FinalPhotoTransform[]
  /** 로고 칸(slotId)별 위치·크기 (편집기에서 바꾼 값) */
  logoTransforms?: Record<string, FinalLogoTransform>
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
  photoTransforms,
  logoTransforms,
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
      if (index !== undefined) {
        const slot = template.imageSlots[index]
        const src = photoSrcs?.[index]
        if (!src && !showEmptySlotHint) return null
        return (
          <FinalPhotoSlot
            key={id}
            slot={slot}
            index={index}
            canvas={canvas}
            src={src}
            transform={photoTransforms?.[index]}
            hintInk={palette.main}
            editable={editable}
          />
        )
      }
      const logo = template.logoSlots.find((item) => item.slotId === id)
      if (!logo || !logoIds.has(id) || !logoSrc) return null
      const transform = { ...DEFAULT_LOGO_TRANSFORM, ...logoTransforms?.[id] }
      // 로고: 옮긴 거리(cqw/cqh)는 바깥 틀에, 크기는 안쪽 상자에 scale 로만.
      // (react-moveable 이 transform 안의 cqw·cqh 를 px 로 잘못 읽어 튀는 문제를 피하려고 ③-1 글자와 같은 구조)
      return (
        <div
          key={id}
          className={styles.logoShell}
          style={{
            ...toPercentBox(logo.bounds, canvas),
            transform: transform.x || transform.y ? `translate3d(${transform.x}cqw, ${transform.y}cqh, 0)` : undefined,
          }}
        >
          <div
            className={styles.slot}
            data-slot-id={id}
            data-slot-kind="logo"
            // 편집기에서 PosterMoveable 이 로고 칸을 찾는 이름표
            data-logo-slot={editable ? id : undefined}
            style={{
              inset: 0,
              clipPath: maskToClipPath(logo.mask, logo.bounds),
              transform: transform.size !== 100 ? `scale(${transform.size / 100})` : undefined,
              cursor: editable ? "move" : undefined,
              touchAction: editable ? "none" : undefined,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={logoSrc}
              alt=""
              draggable={false}
              className={styles.slotImage}
              style={{
                objectFit: logo.fit,
                objectPosition: `${logo.position.x * 100}% ${logo.position.y * 100}%`,
              }}
            />
          </div>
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
          sizeScale={override.size / 100}
          originX={align === "left" ? 0 : align === "right" ? 1 : 0.5}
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
  sizeScale,
  originX,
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
  /** 글자 크기 배율(override.size / 100)과 크기 기준점(왼쪽 0, 가운데 0.5, 오른쪽 1). 이동 손잡이 묶음을 커진 글자에 맞출 때 씁니다. */
  sizeScale: number
  originX: number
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
        // 이동 손잡이·테두리 묶음: 바깥 틀 안에 있어서 글자와 같이 움직이고, 커진 글자 상자에 맞춰집니다.
        // 글자는 위쪽을 기준으로 커지므로 세로 기준점은 0 입니다.
        <TextDragGroup id={nodeId} scaleX={sizeScale} scaleY={sizeScale} originX={originX} originY={0} />
      )}
    </div>
  )
}

// 사진 칸 하나. cover 크기 × 확대로 키운 사진을 칸(마스크) 안에 놓습니다.
// - 사진 원본 크기를 알기 전에는 object-fit: cover 로 먼저 보여줍니다.
// - 빈 칸은 편집기에서만 "사진 넣기" 안내 (저장 파일에는 나오지 않음)
// - 편집기에서는 data-slot-index(사진 번호)와 마스크 모양 테두리(data-slot-outline)를 붙여
//   EditorCanvas 가 고른 칸·AI 손질 중 표시를 보여줄 수 있게 합니다.
function FinalPhotoSlot({
  slot,
  index,
  canvas,
  src,
  transform,
  hintInk,
  editable,
}: {
  slot: ImageSlot
  index: number
  canvas: { x: number; y: number; width: number; height: number }
  src?: string
  transform?: FinalPhotoTransform
  hintInk: string
  editable?: boolean
}) {
  const [natural, setNatural] = useState<{ src: string; width: number; height: number } | null>(null)
  const size = natural && natural.src === src ? natural : null
  const placement = size && transform ? photoPlacement(size, slot.bounds, slot.position, transform) : null
  const box = toPercentBox(slot.bounds, canvas)

  return (
    <>
      <div
        className={styles.slot}
        data-slot-id={slot.slotId}
        data-slot-kind="photo"
        data-slot-index={index}
        style={{ ...box, clipPath: maskToClipPath(slot.mask, slot.bounds) }}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt=""
            draggable={false}
            className={placement ? styles.slotImagePlaced : styles.slotImage}
            // 원본 크기 읽기 (이미 다 받아 둔 사진은 onLoad 가 안 올 수 있어서 ref 에서도 확인)
            ref={(image) => {
              if (image?.complete && image.naturalWidth && natural?.src !== src) {
                setNatural({ src, width: image.naturalWidth, height: image.naturalHeight })
              }
            }}
            onLoad={(event) => {
              const image = event.currentTarget
              if (image.naturalWidth && image.naturalHeight) {
                setNatural({ src, width: image.naturalWidth, height: image.naturalHeight })
              }
            }}
            style={placement ?? {
              objectFit: "cover",
              objectPosition: `${slot.position.x * 100}% ${slot.position.y * 100}%`,
            }}
          />
        ) : (
          <span className={styles.emptySlot} style={{ "--hint-ink": hintInk } as CSSProperties}>
            사진 넣기
          </span>
        )}
      </div>
      {editable && (
        // 고른 사진 칸 테두리 (마스크 모양 그대로). 평소엔 숨겨 두고 EditorCanvas 의 CSS 가 보여줍니다.
        <svg
          className={styles.slotOutline}
          data-slot-outline={index}
          style={box}
          viewBox={`0 0 ${slot.bounds.width} ${slot.bounds.height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {slot.mask.type === "ellipse" ? (
            <ellipse
              cx={slot.bounds.width / 2}
              cy={slot.bounds.height / 2}
              rx={slot.bounds.width / 2}
              ry={slot.bounds.height / 2}
              vectorEffect="non-scaling-stroke"
            />
          ) : slot.mask.type === "polygon" ? (
            <polygon points={slot.mask.points.map(([x, y]) => `${x},${y}`).join(" ")} vectorEffect="non-scaling-stroke" />
          ) : (
            <rect width={slot.bounds.width} height={slot.bounds.height} vectorEffect="non-scaling-stroke" />
          )}
        </svg>
      )}
    </>
  )
}
