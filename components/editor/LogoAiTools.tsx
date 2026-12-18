"use client"

// 로고 배경 지우기(누끼) 버튼 (A 담당) — 2단계 로고 칸, 4단계 로고 탭(새·예전 템플릿)에서 같이 씁니다.
// - "로고 배경 지우기" → POST /api/ai/remove-bg (하루 횟수도 remove-bg)
// - 지운 뒤에는 "원래 로고로" 버튼으로 맨 처음 로고로 되돌릴 수 있어요.
// - 로고 그림은 하나라서, 로고 칸이 여러 개(hs-c-2 등)여도 한 번만 지우면 모든 칸이 같이 바뀌어요.
// - SVG 로고는 이미 배경이 투명한 그림이라 버튼을 끄고 이유를 보여줘요.
//
// 진행 상태와 원본 로고는 이 파일 안의 작은 저장소에 둡니다. 그래서 2단계에서 지운 로고도
// 4단계에서 "원래 로고로" 되돌릴 수 있고, 포스터의 로고 칸(EditorCanvas)에 "손질 중" 덮개를 띄울 수 있어요.
import { useSyncExternalStore } from "react"
import type { DesignFlowState } from "@/components/create/useDesignFlow"
import { ensureUploaded } from "@/lib/upload/uploadImage"
import styles from "./PhotoAiTools.module.css"

type LogoToolsState = {
  busy: boolean
  error: string
  remaining: number | null
  mock: boolean
}

const FAIL_MESSAGE = "로고 배경을 지우지 못했어요. 잠시 후 다시 시도해 주세요."

// ── 작은 저장소 ─────────────────────────────
let state: LogoToolsState = { busy: false, error: "", remaining: null, mock: false }
// 배경을 지운 로고 주소 → 맨 처음 로고 값
const originals = new Map<string, string>()
// 마지막으로 화면에 그린 로고 (기다리는 동안 사장님이 로고를 바꿨는지 확인용)
let latestLogo = ""
const listeners = new Set<() => void>()

function setState(patch: Partial<LogoToolsState>) {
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

function useLogoToolsState() {
  return useSyncExternalStore(subscribe, getState, getState)
}

/** 지금 로고 배경을 지우는 중인지 — EditorCanvas 의 로고 칸 덮개 표시용 */
export function useLogoAiBusy() {
  return useLogoToolsState().busy
}

/** SVG 로고인지 (올린 파일은 data:image/svg+xml, 불러온 로고는 .svg 주소) */
function isSvgLogo(src: string) {
  return src.startsWith("data:image/svg+xml") || /\.svg(?:[?#]|$)/i.test(src)
}

// ── 화면 ─────────────────────────────

export function LogoAiTools({ flow }: { flow: DesignFlowState }) {
  const { logoPreview, setLogoPreview, skipLogo } = flow
  const { busy, error, remaining, mock } = useLogoToolsState()
  latestLogo = logoPreview
  const canRestore = logoPreview !== "" && originals.has(logoPreview)
  const svg = logoPreview !== "" && isSvgLogo(logoPreview)
  const disabledReason = skipLogo || !logoPreview
    ? "먼저 로고 파일을 올려 주세요."
    : svg
      ? "SVG 로고는 이미 배경이 투명한 그림이라 지울 필요가 없어요."
      : ""

  const run = async () => {
    if (state.busy || disabledReason) return
    const before = logoPreview
    setState({ busy: true, error: "", mock: false })

    try {
      // 1. 로고를 우리 Blob(logos/)에 올린 주소 받기 (2단계에서 미리 올려 뒀으면 바로 돌려줌)
      let imageUrl: string
      try {
        imageUrl = await ensureUploaded(before, "logos")
      } catch {
        setState({ error: "로고를 준비하지 못했어요. 잠시 후 다시 시도해 주세요." })
        return
      }

      // 2. AI 서버에 배경 지우기 부탁
      const response = await fetch("/api/ai/remove-bg", {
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

      setState({
        remaining: typeof data.remaining === "number" ? data.remaining : state.remaining,
        mock: Boolean(data.mock),
      })
      if (data.mock) return // 연습 모드에서는 로고를 바꾸지 않아요.

      // 3. 기다리는 동안 사장님이 로고를 바꾸지 않았을 때만 결과로 바꾸기 (위치·크기는 그대로)
      if (latestLogo !== before) return
      originals.set(data.url, originals.get(before) ?? before)
      setLogoPreview(data.url)
    } catch {
      setState({ error: FAIL_MESSAGE })
    } finally {
      setState({ busy: false })
    }
  }

  const restore = () => {
    const original = originals.get(logoPreview)
    if (original === undefined) return
    setLogoPreview(original)
    setState({ error: "", mock: false })
  }

  return (
    <div className={styles.tools}>
      <span className={styles.title}>AI 로고 손질</span>
      <div className={canRestore ? styles.buttons : undefined}>
        <button
          type="button"
          className={styles.button}
          disabled={busy || Boolean(disabledReason)}
          onClick={run}
          style={canRestore ? undefined : { width: "100%" }}
        >
          {busy ? "배경 지우는 중… (최대 1분)" : "로고 배경 지우기"}
        </button>
        {canRestore && (
          <button type="button" className={styles.restore} disabled={busy} onClick={restore}>
            원래 로고로
          </button>
        )}
      </div>
      {disabledReason && logoPreview && <p className={styles.note}>{disabledReason}</p>}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {mock && <p className={styles.note}>연습 모드예요. 실제 결제 후에는 로고 배경이 지워져요.</p>}
      {remaining !== null && <p className={styles.note}>오늘 남은 횟수 {remaining}회</p>}
    </div>
  )
}
