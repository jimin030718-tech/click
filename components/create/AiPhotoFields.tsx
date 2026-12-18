"use client"

import type { DesignFlowState } from "@/components/create/useDesignFlow"
import styles from "./AiPhotoFields.module.css"

const DESCRIPTION_MAX = 60

// 2단계 "01 사진" 맨 위: "어떤 가게인가요?" 두 버튼.
// 직접 올린 사진을 4단계에서 보정할 때도, AI 예시 사진을 만들 때도 이 값으로 음식/상품 지시를 고릅니다.
// 화면 상태에만 두고 저장하지 않아요. (4단계 보정 버튼 아래에서도 바꿀 수 있어요)
export function renderBusinessKindField(flow: DesignFlowState) {
  const { businessKind, setBusinessKind } = flow
  return (
    <div className={`${styles.kind} ${styles.kindTop}`} role="radiogroup" aria-label="어떤 가게인가요?">
      <span>어떤 가게인가요?</span>
      <div>
        {([
          ["food", "카페·식당"],
          ["product", "그 밖의 가게"],
        ] as const).map(([kind, label]) => (
          <button
            type="button"
            role="radio"
            aria-checked={businessKind === kind}
            key={kind}
            onClick={() => setBusinessKind(kind)}
          >
            {label}
          </button>
        ))}
      </div>
      <small>AI로 사진을 만들거나 보정할 때 가게 종류에 맞춰 다듬어요.</small>
    </div>
  )
}

// 2단계: "직접 찍은 사진이 없어요"를 켰을 때, 사진이 비어 있는 칸마다 "어떤 사진이 필요한가요?" 설명 입력칸.
// 비워 두면 입력한 제목·메뉴 정보로 대신 만듭니다. (실제 만들기는 3단계 "AI 포스터 생성하기" 때)
export function renderAiPhotoFields(flow: DesignFlowState) {
  const { useAiImage, photoPreviews, photoDescriptions, setPhotoDescriptions, imageSlotCount, businessKind } = flow
  if (!useAiImage) return null
  const emptySlots = photoPreviews.flatMap((photo, index) => (photo ? [] : [index]))
  if (!emptySlots.length) return null

  return (
    <div className={`dynamic-fields ${styles.fields}`}>
      {/* "어떤 가게인가요?" 는 "01 사진" 맨 위로 옮겼어요 (renderBusinessKindField) */}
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
              placeholder={
                businessKind === "food"
                  ? "예: 딸기 라떼 한 잔, 투명 유리컵, 생딸기 토핑, 나무 테이블"
                  : "예: 하얀 머그컵 하나, 무광 도자기, 원목 선반 위"
              }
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
