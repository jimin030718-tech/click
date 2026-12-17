"use client"

// 4단계 편집기 → 사진 탭의 AI 사진 손질 버튼 (A 담당)
// - "배경 지우기" → POST /api/ai/remove-bg
// - "화질 올리기" → POST /api/ai/upscale
// - 바꾼 뒤에는 "원래 사진으로" 버튼으로 되돌릴 수 있어요.
//
// 진행 상태(손질 중인 사진 번호, 오류, 남은 횟수)와 원본 주소는 이 파일 안의 작은 저장소에 둡니다.
// 그래서 손질 중에 다른 탭(글자·배경)으로 가도 결과가 제대로 들어오고,
// 포스터 위 사진 틀(EditorCanvas)에도 같은 "손질 중" 표시를 띄울 수 있어요.
import { useSyncExternalStore, type Dispatch, type SetStateAction } from "react"
import { ensureUploaded } from "@/lib/upload/uploadImage"
import styles from "./PhotoAiTools.module.css"

type AiAction = "remove-bg" | "upscale"

type AiToolsState = {
  busy: { index: number; action: AiAction } | null
  error: string
  remaining: number | null
  mock: boolean
}

const FAIL_MESSAGE = "사진 손질에 실패했어요. 잠시 후 다시 시도해 주세요."

// ── 작은 저장소 ─────────────────────────────
let state: AiToolsState = { busy: null, error: "", remaining: null, mock: false }
// AI 결과 주소 → 손질 전 사진 값 (몇 번을 손질해도 맨 처음 사진으로 돌아가요)
const originals = new Map<string, string>()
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
  photoPreviews: string[]
  setPhotoPreviews: Dispatch<SetStateAction<string[]>>
  activePhotoIndex: number
  /** 사진을 안 올렸을 때 보이는 템플릿 기본 사진 주소. 최종 템플릿은 기본 사진이 없어서 "" */
  fallbackSrc: string
}

export function PhotoAiTools({
  photoPreviews,
  setPhotoPreviews,
  activePhotoIndex,
  fallbackSrc,
}: PhotoAiToolsProps) {
  const { busy, error, remaining, mock } = useAiToolsState()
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

      // 2. AI 서버에 손질 부탁
      const response = await fetch(`/api/ai/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl }),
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

      // 3. 그 번호의 사진만 결과로 바꾸기 (위치·확대값은 그대로)
      const resultUrl = data.url
      originals.set(resultUrl, originals.get(before) ?? before)
      setPhotoPreviews((current) => {
        // 기다리는 동안 사장님이 사진을 직접 바꿨다면 덮어쓰지 않아요.
        if ((current[index] ?? "") !== before) return current
        const next = [...current]
        next[index] = resultUrl
        return next
      })
    } catch {
      setState({ error: FAIL_MESSAGE })
    } finally {
      setState({ busy: null })
    }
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
    setState({ error: "", mock: false })
  }

  const label = (action: AiAction, text: string) =>
    busy?.action === action ? "손질 중… (최대 1분)" : text

  return (
    <div className={styles.tools}>
      <span className={styles.title}>AI 사진 손질</span>
      <div className={styles.buttons}>
        <button
          type="button"
          className={styles.button}
          disabled={busy !== null || noPhoto}
          onClick={() => run("remove-bg")}
        >
          {label("remove-bg", "배경 지우기")}
        </button>
        <button
          type="button"
          className={styles.button}
          disabled={busy !== null || noPhoto}
          onClick={() => run("upscale")}
        >
          {label("upscale", "화질 올리기")}
        </button>
      </div>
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
