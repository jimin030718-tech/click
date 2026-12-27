// fal 대기열. 요청을 맡기고 번호만 받은 뒤, 나중에 상태와 결과를 묻습니다. ⚠️ 서버 코드에서만 import 하세요.
//
// - 자동 재시도를 끄고(X-Fal-No-Retry) 5분 안에 시작하지 못하면 그만둡니다. 시작 전에는 과금되지 않습니다.
// - 메모와 사진이 fal 에 남지 않게 요청 기록 저장을 끕니다. 대신 결과를 1시간 안에 받아야 합니다.
// - 5xx 는 과금되지 않지만 422(입력 거절)는 과금될 수 있습니다. (fal 문서 FAQ, 2026-12 확인)
const HOST = "https://queue.fal.run/"
// 상태와 결과 주소에는 앞 두 칸(소유자/앱)만 씁니다. "/edit"나 "/layer-decomposition"까지 넣으면 405 오류가 납니다.
// (2026-12-24 실제 주소로 확인. fal 의 API 명세에는 세 칸으로 적혀 있지만 맞지 않습니다.)
const APP = "google/nano-banana-3"
// 결과 이미지가 fal 에 남아 있는 시간
export const FILE_SECONDS = 7200

export type QueueState = "waiting" | "completed" | "missing"
export type QueueResult =
  | { state: "ok"; urls: string[]; costUsd: number | null; tokens?: Record<string, number> }
  | { state: "not-billed" | "rejected" | "missing" | "retry" }

/** 접수되지 않은 것이 확실한 거절 */
export class QueueRejected extends Error {}

export function createFalQueue(key: string, send: typeof fetch = fetch) {
  const headers = { Authorization: "Key " + key }
  const ask = (path: string) =>
    send(`${HOST}${APP}/requests/${path}`, { headers, redirect: "error", signal: AbortSignal.timeout(15_000) })

  return {
    /** 응답을 못 받거나 5xx 면 접수됐는지 알 수 없으므로 일반 오류를 던집니다. */
    async submit({ model, body }: { model: string; body: Record<string, unknown> }, timeoutMs = 30_000) {
      if (!model.startsWith(APP)) throw new QueueRejected()
      const response = await send(HOST + model, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          ...headers,
          "Content-Type": "application/json",
          "X-Fal-No-Retry": "1",
          "X-Fal-Request-Start-Timeout": "300",
          "X-Fal-Store-IO": "0",
          "X-Fal-Object-Lifecycle-Preference": JSON.stringify({ expiration_duration_seconds: FILE_SECONDS }),
        },
        body: JSON.stringify(body),
      })
      if (response.status >= 400 && response.status < 500 && response.status !== 408) throw new QueueRejected()
      const id = response.ok ? (await response.json())?.request_id : null
      if (typeof id !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(id)) throw new Error("fal queue response")
      return id
    },

    async state(id: string): Promise<QueueState> {
      const response = await ask(id + "/status")
      if (response.status === 404) return "missing"
      if (!response.ok) throw new Error("fal queue status")
      return (await response.json())?.status === "COMPLETED" ? "completed" : "waiting"
    },

    async result(id: string): Promise<QueueResult> {
      const response = await ask(id)
      if (response.status === 404) return { state: "missing" }
      if (response.status >= 500) return { state: "not-billed" }
      if (response.status === 422 || response.status === 499) return { state: "rejected" }
      if (!response.ok) return { state: "retry" }
      const data = await response.json()
      const cost = data?.usage?.cost
      // 그림은 images, 분리는 layers 에 순서대로 들어 있습니다.
      const files: unknown = data?.images ?? data?.layers
      const urls = Array.isArray(files) ? files.map((file) => file?.url) : []
      return {
        state: "ok",
        urls: urls.every((url) => typeof url === "string") ? urls : [],
        tokens: Object.fromEntries(["input_tokens", "output_text_tokens", "output_image_tokens"]
          .filter(k => Number.isSafeInteger(data?.usage?.[k])).map(k => [k, data.usage[k]])),
        costUsd: typeof cost === "number" && Number.isFinite(cost) && cost >= 0 ? cost : null,
      }
    },
  }
}
