"use client"

// 4단계 편집기 → 사진 탭 (최종 템플릿 전용)
// - 사진 칸 고르기 (포스터의 사진 칸을 눌러도 골라집니다. 마스크 모양 밖은 그 칸이 아니에요)
// - 사진 올리기·교체 (그 칸 하나만, 위치·확대는 처음 값으로)
// - 확대 슬라이더(100~180%), 원래 위치로 → 되돌리기 1칸씩
// - AI 사진 손질: 고른 칸 하나만 바뀝니다. 빈 칸이면 버튼이 꺼져요.
// 사진 주소·위치·확대는 useDesignFlow 의 photoPreviews·photoTransforms (imageSlots 순서 = AI 사진 번호)

import type { DesignFlowState } from "@/components/create/useDesignFlow"
import type { FinalTemplateEntry } from "@/components/create/templateCatalog"
import { PhotoAiTools } from "@/components/editor/PhotoAiTools"
import { AiPhotoRegenerate } from "@/components/editor/AiPhotoRegenerate"
import { FINAL_PHOTO_SCALE_RANGE } from "@/components/editor/final/finalPosterStyle"
import styles from "./FinalTextPanel.module.css"

type ImageSlot = FinalTemplateEntry["template"]["imageSlots"][number]

const slotLabel = (slot: ImageSlot, index: number, count: number) => {
  const role = slot.cropIntent === "main" ? " · 메인" : slot.cropIntent === "detail" ? " · 확대" : ""
  return count > 1 ? `사진 ${index + 1}${role}` : `사진${role}`
}

export function renderFinalPhotoPanel(flow: DesignFlowState, entry: FinalTemplateEntry) {
  const {
    photoPreviews,
    setPhotoPreviews,
    photoTransforms,
    activePhotoIndex,
    setActivePhotoIndex,
    readPhoto,
    updatePhotoTransform,
  } = flow
  const slots = entry.template.imageSlots
  const index = Math.min(activePhotoIndex, slots.length - 1)
  const photo = photoPreviews[index] ?? ""
  const transform = photoTransforms[index] ?? { x: 0, y: 0, scale: 1 }

  return (
    <div className="editor-controls">
      <div className="control-heading">
        <span>사진 위치·크기</span>
        <p>포스터의 사진 칸을 끌어서 위치를, 마우스 휠로 크기를 바꿀 수 있어요.</p>
      </div>

      {slots.length > 1 && (
        <div className={styles.nodeList} role="tablist" aria-label="사진 칸 고르기">
          {slots.map((slot, slotIndex) => (
            <button
              type="button"
              role="tab"
              key={slot.slotId}
              aria-selected={slotIndex === index}
              className={slotIndex === index ? styles.nodeActive : styles.node}
              onClick={() => setActivePhotoIndex(slotIndex)}
            >
              {slotLabel(slot, slotIndex, slots.length)}
              {photoPreviews[slotIndex] ? "" : " (비어 있음)"}
            </button>
          ))}
        </div>
      )}

      {!photo && <p className="logo-empty-message">이 칸은 비어 있어요. 아래 버튼으로 사진을 올려 주세요.</p>}

      <label className="logo-file-button">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            readPhoto(index, event)
            // 새 사진은 처음 위치·확대로 (사진 교체는 되돌리기에 넣지 않음 — 예전 템플릿과 같음)
            updatePhotoTransform(index, { x: 0, y: 0, scale: 1 }, false)
            event.target.value = ""
          }}
        />
        {photo ? "다른 사진으로 교체" : "사진 올리기"}
      </label>

      <PhotoAiTools
        photoPreviews={photoPreviews}
        setPhotoPreviews={setPhotoPreviews}
        activePhotoIndex={index}
        // 최종 템플릿에는 기본 사진이 없어서, 빈 칸이면 AI 버튼이 꺼집니다.
        fallbackSrc=""
      />
      <AiPhotoRegenerate flow={flow} />

      <label className="range-control">
        <span>
          <b>확대</b>
          <em>{Math.round(transform.scale * 100)}%</em>
        </span>
        <input
          type="range"
          min={FINAL_PHOTO_SCALE_RANGE.min * 100}
          max={FINAL_PHOTO_SCALE_RANGE.max * 100}
          value={transform.scale * 100}
          disabled={!photo}
          onChange={(event) => updatePhotoTransform(index, { scale: Number(event.target.value) / 100 })}
        />
      </label>
      <button
        type="button"
        className="reset-control"
        disabled={!photo}
        onClick={() => updatePhotoTransform(index, { x: 0, y: 0, scale: 1 })}
      >
        원래 위치로 되돌리기
      </button>
    </div>
  )
}
