"use client"

import { useState } from "react"
import type { DesignFlowState } from "@/components/create/useDesignFlow"
import styles from "./AiPhotoRegenerate.module.css"

// 4단계 사진 패널: 고른 칸의 "AI 예시 사진" 표시와 "AI로 다시 만들기" 버튼.
// - AI로 만든 칸이거나, "직접 찍은 사진이 없어요"를 고른 상태의 빈 칸에서만 보입니다.
// - 누르면 그 칸만 다시 만들고, 하루 AI 사진 횟수 1회가 사용돼요. (실패하면 사진은 그대로)
// - "AI 예시 사진" 표시는 패널에만 있고, 포스터와 저장 파일에는 나오지 않습니다.
export function AiPhotoRegenerate({ flow }: { flow: DesignFlowState }) {
  const {
    activePhotoIndex,
    photoPreviews,
    aiPhotoSlots,
    aiPhotoJobs,
    aiPhotoNotice,
    aiPhotoRemaining,
    useAiImage,
    generateAiPhoto,
  } = flow
  const [error, setError] = useState("")
  const index = activePhotoIndex
  const photo = photoPreviews[index] ?? ""
  const isAiPhoto = Boolean(aiPhotoSlots[index] && photo)
  const busy = aiPhotoJobs.some((job) => job === "working")
  const working = aiPhotoJobs[index] === "working"
  const noRemaining = aiPhotoRemaining === 0

  if (!isAiPhoto && !(useAiImage && !photo)) {
    return aiPhotoNotice ? <p className={styles.notice}>{aiPhotoNotice}</p> : null
  }

  const regenerate = async () => {
    if (busy || noRemaining) return
    setError("")
    const failure = await generateAiPhoto(index)
    if (failure) setError(failure)
  }

  return (
    <div className={styles.box}>
      <div className={styles.head}>
        <span className={styles.title}>AI 사진 만들기</span>
        {isAiPhoto && <b className={styles.badge}>AI 예시 사진</b>}
      </div>
      {isAiPhoto && (
        <p className={styles.note}>
          AI가 만든 예시 사진이에요. 실제 상품과 다를 수 있어요.
          {photo.startsWith("data:image/svg+xml") && " (연습 모드 그림)"}
        </p>
      )}
      <button type="button" className={styles.button} disabled={busy || noRemaining} onClick={regenerate}>
        {working ? "만드는 중… (최대 1분)" : isAiPhoto ? "AI로 다시 만들기" : "AI로 이 칸 만들기"}
      </button>
      <p className={styles.note}>
        {noRemaining
          ? "오늘 AI 사진 만들기 횟수를 모두 썼어요. 내일 다시 이용해 주세요."
          : `누르면 이 칸만 새로 만들고, 오늘 AI 사진 횟수 1회가 사용돼요.${
              aiPhotoRemaining !== null ? ` (남은 횟수 ${aiPhotoRemaining}회)` : ""
            }`}
      </p>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {aiPhotoNotice && <p className={styles.notice}>{aiPhotoNotice}</p>}
    </div>
  )
}
