// "직접 찍은 사진이 없어요" → AI 예시 사진 만들기: 화면에서 서버(/api/ai/generate)를 부르는 도우미.
// FAL_KEY·프롬프트 조립은 모두 서버에서만 합니다. 여기서는 칸 정보와 짧은 설명만 보냅니다.

/** 칸별 만들기 상태: 대기 / 만드는 중 / 완료 / 실패 / 횟수가 모자라 건너뜀 */
export type AiPhotoJob = "idle" | "working" | "done" | "failed" | "skipped"

export type AiPhotoResult =
  | { ok: true; url: string; mock: boolean; remaining?: number }
  | { ok: false; error: string; remaining?: number }

/** 사장님이 칸 설명을 비워 두면, 입력한 제목·메뉴·내용으로 대신 설명합니다. */
export function fallbackPhotoDescription(parts: (string | undefined)[], category: string) {
  const text = parts
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ")
    .slice(0, 200)
  return text || `${category} 포스터에 어울리는 사진`
}

export async function requestAiPhoto(input: {
  templateId: string
  imageSlotIndex: number
  imageDescription: string
  moodId: string
  paletteIndex: number
  /** 3단계 추가 키워드 (비어 있으면 보내지 않음) */
  extraKeyword?: string
  /** 카페·식당이면 "food", 그 밖의 가게면 "product" */
  subjectKind?: "food" | "product"
}): Promise<AiPhotoResult> {
  try {
    const response = await fetch("/api/ai/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    })
    const data = (await response.json().catch(() => ({}))) as {
      url?: string
      mock?: boolean
      remaining?: number
      error?: string
    }
    if (!response.ok || !data.url) {
      return { ok: false, error: data.error || "예시 사진을 만들지 못했어요.", remaining: data.remaining }
    }
    return { ok: true, url: data.url, mock: Boolean(data.mock), remaining: data.remaining }
  } catch {
    return { ok: false, error: "인터넷 연결을 확인해 주세요." }
  }
}
