"use client"

// 4단계 편집기 → 사진 탭의 AI 사진 손질 버튼 (A 담당)
// - "상업 사진처럼 보정" → POST /api/ai/enhance (고른 칸 하나만, 포스터의 무드·팔레트·업종을 같이 보냄)
// - 바꾼 뒤에는 그 칸의 위치·확대를 처음 값으로 되돌리고, "원래 사진으로" 버튼으로 되돌릴 수 있어요.
// (배경 지우기는 로고 전용으로 옮겼어요 → LogoAiTools)
//
// 진행 상태(손질 중인 사진 번호, 오류, 남은 횟수)와 원본 주소는 이 파일 안의 작은 저장소에 둡니다.
// 그래서 손질 중에 다른 탭(글자·배경)으로 가도 결과가 제대로 들어오고,
// 포스터 위 사진 틀(EditorCanvas)에도 같은 "손질 중" 표시를 띄울 수 있어요.
import { useSyncExternalStore } from "react"
import type { DesignFlowState } from "@/components/create/useDesignFlow"
import { ensureUploaded } from "@/lib/upload/uploadImage"
import styles from "./PhotoAiTools.module.css"

type AiAction = "enhance"

const DEFAULT_TRANSFORM = { x: 0, y: 0, scale: 1 }

type AiToolsState = {
  busy: { index: number; action: AiAction } | null
  error: string
  remaining: number | null
  mock: boolean
}

const FAIL_MESSAGE = "사진 보정에 실패했어요. 잠시 후 다시 시도해 주세요."

// ── 작은 저장소 ─────────────────────────────
let state: AiToolsState = { busy: null, error: "", remaining: null, mock: false }
// AI 결과 주소 → 손질 전 사진 값 (몇 번을 손질해도 맨 처음 사진으로 돌아가요)
const originals = new Map<string, string>()
// 마지막으로 화면에 그린 사진 목록 (기다리는 동안 사장님이 사진을 바꿨는지 확인용)
let latestPhotos: string[] = []
const listeners = new Set<() => void>()

function setState(patch: Partial<AiToolsState>) {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const getState = () => state
const getServerState = () => state

function useAiToolsState() {
  return useSyncExternalStore(subscribe, getState, getServerState)
}

/** 지금 AI 손질 중인 사진 번호 (없으면 null) — EditorCanvas 의 덮개 표시용 */
export function usePhotoAiBusyIndex() {
  return useAiToolsState().busy?.index ?? null
}

// ── 화면 ─────────────────────────────

type PhotoAiToolsProps = {
  flow: DesignFlowState
  activePhotoIndex: number
  /** 사진을 안 올렸을 때 보이는 템플릿 기본 사진 주소. 최종 템플릿은 기본 사진이 없어서 "" */
  fallbackSrc: string
}

export function PhotoAiTools({ flow, activePhotoIndex, fallbackSrc }: PhotoAiToolsProps) {
  const { photoPreviews, setPhotoPreviews, setPhotoTransforms, businessKind, setBusinessKind } = flow
  const { busy, error, remaining, mock } = useAiToolsState()
  latestPhotos = photoPreviews
  const currentValue = photoPreviews[activePhotoIndex] ?? ""
  const canRestore = currentValue !== "" && originals.has(currentValue)
  // 손질할 사진이 없음 (최종 템플릿의 빈 칸). 예전 템플릿은 기본 사진이 있어서 해당 없음
  const noPhoto = currentValue === "" && fallbackSrc === ""

  const run = async (action: AiAction) => {
    if (state.busy || noPhoto) return
    const index = activePhotoIndex
    const before = photoPreviews[index] ?? ""
    setState({ busy: { index, action }, error: "", mock: false })

    try {
      // 1. 사진을 우리 Blob 에 올린 주소 받기 (이미 올렸으면 바로 돌려줌)
      let imageUrl: string
      try {
        imageUrl = await ensureUploaded(before || fallbackSrc)
      } catch {
        setState({ error: "사진을 준비하지 못했어요. 잠시 후 다시 시도해 주세요." })
        return
      }

      // 2. AI 서버에 보정 부탁 (템플릿 id: 최종 템플릿은 템플릿 id, 예전 템플릿은 poster id — AI 사진 만들기와 같음)
      const response = await fetch(`/api/ai/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageUrl,
          templateId: flow.final?.id ?? flow.poster.id,
          imageSlotIndex: index,
          moodId: flow.mood,
          paletteIndex: flow.paletteIndex,
          subjectKind: flow.businessKind,
        }),
      })
      const data = (await response.json().catch(() => ({}))) as {
        url?: string
        mock?: boolean
        remaining?: number
        error?: string
        message?: string
      }

      if (!response.ok || !data.url) {
        setState({ error: data.error || data.message || FAIL_MESSAGE })
        return
      }

      // 4·5. 남은 횟수, 연습 모드 안내
      setState({
        remaining: typeof data.remaining === "number" ? data.remaining : state.remaining,
        mock: Boolean(data.mock),
      })
      if (data.mock) return // 연습 모드에서는 사진을 바꾸지 않아요.

      // 3. 그 번호의 사진만 결과로 바꾸기. 결과는 칸 비율로 새로 구성되므로 위치·확대는 처음 값으로
      const resultUrl = data.url
      originals.set(resultUrl, originals.get(before) ?? before)
      // 기다리는 동안 사장님이 사진을 직접 바꿨다면 덮어쓰지 않아요.
      if ((latestPhotos[index] ?? "") !== before) return
      setPhotoPreviews((current) => {
        if ((current[index] ?? "") !== before) return current
        const next = [...current]
        next[index] = resultUrl
        return next
      })
      resetTransform(index)
    } catch {
      setState({ error: FAIL_MESSAGE })
    } finally {
      setState({ busy: null })
    }
  }

  // 위치·확대를 처음 값으로 (사진 교체와 같이 되돌리기 기록에는 넣지 않아요)
  function resetTransform(index: number) {
    setPhotoTransforms((current) =>
      current.map((transform, photoIndex) => (photoIndex === index ? { ...DEFAULT_TRANSFORM } : transform)),
    )
  }

  const restore = () => {
    const original = originals.get(currentValue)
    if (original === undefined) return
    const index = activePhotoIndex
    setPhotoPreviews((current) => {
      const next = [...current]
      next[index] = original
      return next
    })
    resetTransform(index)
    setState({ error: "", mock: false })
  }

  const label = (action: AiAction, text: string) =>
    busy?.action === action ? "보정 중… (최대 1분 30초)" : text

  return (
    <div className={styles.tools}>
      <span className={styles.title}>AI 사진 손질</span>
      <button
        type="button"
        className={styles.button}
        disabled={busy !== null || noPhoto}
        onClick={() => run("enhance")}
      >
        {label("enhance", "상업 사진처럼 보정")}
      </button>
      <p className={styles.note}>
        {"AI가 사진을 새로 다듬어요. 실제 상품과 다르면 '원래 사진으로'를 눌러주세요."}
      </p>
      {/* 2단계 "어떤 가게인가요?" 값. 여기서 바꿔도 같은 값이 바뀌어요. */}
      <p className={styles.kind}>
        {businessKind === "food" ? "카페·식당 사진으로 보정해요" : "가게 상품 사진으로 보정해요"}
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => setBusinessKind(businessKind === "food" ? "product" : "food")}
        >
          {businessKind === "food" ? "그 밖의 가게로 바꾸기" : "카페·식당으로 바꾸기"}
        </button>
      </p>
      {canRestore && (
        <button
          type="button"
          className={styles.restore}
          disabled={busy !== null}
          onClick={restore}
        >
          원래 사진으로
        </button>
      )}
      {noPhoto && <p className={styles.note}>먼저 사진을 넣어 주세요.</p>}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {mock && (
        <p className={styles.note}>연습 모드예요. 실제 결제 후에는 사진이 바뀌어요.</p>
      )}
      {remaining !== null && <p className={styles.note}>오늘 남은 횟수 {remaining}회</p>}
    </div>
  )
}
