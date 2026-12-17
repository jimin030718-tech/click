"use client"

import type { DesignFlowState } from "@/components/create/useDesignFlow"
import type { AiPhotoJob } from "@/components/create/aiPhotoRequest"
import styles from "./AiPhotoProgress.module.css"

const JOB_LABELS: Record<Exclude<AiPhotoJob, "idle">, string> = {
  working: "만드는 중…",
  done: "완료",
  failed: "실패 · 4단계에서 사진 넣기",
  skipped: "횟수 부족 · 4단계에서 사진 넣기",
}

// 3단계 "AI 포스터 생성하기" 뒤 로딩 화면 안의 칸별 진행 표시 (AI 예시 사진을 만들 때만)
export function renderAiPhotoProgress(flow: DesignFlowState) {
  const { aiPhotoJobs, imageSlotCount } = flow
  const jobs = aiPhotoJobs.flatMap((job, index) => (job === "idle" ? [] : [{ job, index }]))
  if (!jobs.length) return null
  const finished = jobs.filter(({ job }) => job !== "working").length

  return (
    <div className={styles.progress}>
      <div className="generation-progress">
        <i style={{ width: `${Math.max(8, (finished / jobs.length) * 100)}%` }} />
      </div>
      <ul className={styles.list}>
        {jobs.map(({ job, index }) => (
          <li key={index} className={styles[job]}>
            <span>{imageSlotCount > 1 ? `사진 ${index + 1}` : "메인 사진"}</span>
            <b>{JOB_LABELS[job as Exclude<AiPhotoJob, "idle">]}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}
