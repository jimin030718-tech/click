"use client"

// 4단계 편집기 → 로고 탭 (최종 템플릿 전용)
// - 로고 칸 고르기 (hs-c-2 처럼 2칸이면 각각 따로 움직임. 로고 그림은 하나를 같이 씀)
// - 로고 교체, 크기·가로·세로 슬라이더, 초기화 → 바꿀 때마다 되돌리기 1칸
// - 로고 칸이 없는 템플릿(hs-a-3 등)은 안내만 보여줍니다.
// 위치·크기는 useDesignFlow 의 finalLogoTransforms (로고 칸 slotId 별, 위치는 포스터 대비 %)

import type { DesignFlowState } from "@/components/create/useDesignFlow"
import type { FinalTemplateEntry } from "@/components/create/templateCatalog"
import {
  DEFAULT_LOGO_TRANSFORM,
  FINAL_LOGO_POSITION_LIMIT,
  FINAL_LOGO_SIZE_RANGE,
} from "@/components/editor/final/finalPosterStyle"
import { LogoAiTools } from "@/components/editor/LogoAiTools"
import styles from "./FinalTextPanel.module.css"

export function renderFinalLogoPanel(flow: DesignFlowState, entry: FinalTemplateEntry) {
  const {
    logoPreview,
    setLogoPreview,
    setSkipLogo,
    readFile,
    finalLogoTransforms,
    updateFinalLogoTransform,
    selectedFinalLogo,
    setSelectedFinalLogo,
  } = flow
  const slots = entry.template.logoSlots

  if (slots.length === 0) {
    return (
      <div className="editor-controls">
        <div className="control-heading">
          <span>로고 수정</span>
        </div>
        <p className="logo-empty-message">이 템플릿에는 로고 자리가 없어요.</p>
      </div>
    )
  }

  const slotId = slots.some((slot) => slot.slotId === selectedFinalLogo) ? selectedFinalLogo! : slots[0].slotId
  const transform = { ...DEFAULT_LOGO_TRANSFORM, ...finalLogoTransforms[slotId] }
  const slider = (label: string, key: "x" | "y" | "size", min: number, max: number, unit: string) => (
    <label className="range-control">
      <span>
        <b>{label}</b>
        <em>
          {Math.round(transform[key])}
          {unit}
        </em>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={transform[key]}
        onChange={(event) => updateFinalLogoTransform(slotId, { [key]: Number(event.target.value) })}
      />
    </label>
  )

  return (
    <div className="editor-controls">
      <div className="control-heading">
        <span>로고 수정</span>
        <p>
          포스터의 로고를 눌러 끌면 위치가, 모서리를 끌면 크기가 바뀌어요.
          {slots.length > 1 && ` 로고 자리 ${slots.length}곳에 같은 로고가 들어가고, 위치·크기는 따로 바꿀 수 있어요.`}
        </p>
      </div>

      {slots.length > 1 && (
        <div className={styles.nodeList} role="tablist" aria-label="로고 칸 고르기">
          {slots.map((slot, index) => (
            <button
              type="button"
              role="tab"
              key={slot.slotId}
              aria-selected={slot.slotId === slotId}
              className={slot.slotId === slotId ? styles.nodeActive : styles.node}
              onClick={() => setSelectedFinalLogo(slot.slotId)}
            >
              로고 {index + 1}
            </button>
          ))}
        </div>
      )}

      {logoPreview ? (
        <div className="logo-editor-preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoPreview} alt="편집 중인 브랜드 로고" />
        </div>
      ) : (
        <p className="logo-empty-message">
          아직 등록된 로고가 없습니다. 아래 버튼에서 PNG, SVG 또는 WEBP 파일을 추가해주세요.
        </p>
      )}
      <label className="logo-file-button">
        <input
          type="file"
          accept="image/png,image/svg+xml,image/webp"
          onChange={(event) =>
            readFile(event, (value) => {
              setLogoPreview(value)
              setSkipLogo(false)
            })
          }
        />
        {logoPreview ? "다른 로고로 교체" : "로고 파일 추가"}
      </label>
      {/* 로고 그림은 하나라서 칸이 여러 개여도 한 번만 지우면 모든 칸이 같이 바뀌어요. */}
      {logoPreview && <LogoAiTools flow={flow} />}

      {logoPreview && (
        <>
          {slider("로고 크기", "size", FINAL_LOGO_SIZE_RANGE.min, FINAL_LOGO_SIZE_RANGE.max, "%")}
          {slider("가로 위치", "x", -FINAL_LOGO_POSITION_LIMIT, FINAL_LOGO_POSITION_LIMIT, "%")}
          {slider("세로 위치", "y", -FINAL_LOGO_POSITION_LIMIT, FINAL_LOGO_POSITION_LIMIT, "%")}
          <button
            type="button"
            className="reset-control"
            onClick={() => updateFinalLogoTransform(slotId, { ...DEFAULT_LOGO_TRANSFORM })}
          >
            로고 위치 초기화
          </button>
        </>
      )}
    </div>
  )
}
