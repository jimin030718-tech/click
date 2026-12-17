"use client"

import type { DesignFlowState } from "@/components/create/useDesignFlow"
import styles from "./AiPhotoFields.module.css"

const DESCRIPTION_MAX = 60

// 2단계: "직접 찍은 사진이 없어요"를 켰을 때, 사진이 비어 있는 칸마다 "어떤 사진이 필요한가요?" 설명 입력칸.
// 비워 두면 입력한 제목·메뉴 정보로 대신 만듭니다. (실제 만들기는 3단계 "AI 포스터 생성하기" 때)
export function renderAiPhotoFields(flow: DesignFlowState) {
  const { useAiImage, photoPreviews, photoDescriptions, setPhotoDescriptions, imageSlotCount } = flow
  if (!useAiImage) return null
  const emptySlots = photoPreviews.flatMap((photo, index) => (photo ? [] : [index]))
  if (!emptySlots.length) return null

  return (
    <div className={`dynamic-fields ${styles.fields}`}>
      {emptySlots.map((index) => {
        const value = photoDescriptions[index] ?? ""
        const slotName = imageSlotCount > 1 ? `사진 ${index + 1}` : "메인 사진"
        return (
          <label className="wide" key={index}>
            <span>
              어떤 사진이 필요한가요? · {slotName}
              <em>
                {value.length}/{DESCRIPTION_MAX}
              </em>
            </span>
            <input
              maxLength={DESCRIPTION_MAX}
              value={value}
              onChange={(event) =>
                setPhotoDescriptions((current) =>
                  current.map((text, textIndex) => (textIndex === index ? event.target.value : text)),
                )
              }
              placeholder="예: 딸기 타르트 두 조각, 나무 테이블"
            />
            <small className="field-question">비워 두면 제목·메뉴 정보로 어울리는 사진을 만들어요.</small>
          </label>
        )
      })}
      <p className={styles.note}>
        AI가 만든 예시 사진이에요. 실제 상품과 다를 수 있어요. 한 칸에 하루 AI 사진 횟수 1회가 사용돼요.
      </p>
    </div>
  )
}
