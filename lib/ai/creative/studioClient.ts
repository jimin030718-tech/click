// AI 포스터 화면이 서버와 주고받는 공통 부분 (브라우저용)
const api = "/api/creative"
export const POLL_MS = 4000

export type JobStatus = "reserved" | "submitted" | "finalizing" | "succeeded" | "failed" | "cancelled" | "unknown"
export type Kind = "generate" | "split" | "text"
export type Job = {
  id: string
  kind: Kind
  status: JobStatus
  parentId: string | null
  createdAt: string
  message?: string
  memo?: string
  /** 저장한 편집본의 번호. null 이면 편집하지 않음, 없으면 아직 확인하지 못함 */
  edited?: string | null
}
export type Quota = { limit: number; remaining: number; budgetLeft: boolean }
export type Usage = Record<Kind, Quota>

export const stages: Record<Kind, Partial<Record<JobStatus, string>>> = {
  generate: {
    reserved: "디자인 방향을 구상하고 있어요",
    submitted: "포스터를 제작하고 있어요",
    finalizing: "결과물을 준비하고 있어요",
  },
  split: {
    reserved: "포스터를 보내고 있어요",
    submitted: "배경, 상품, 글자를 나누고 있어요",
    finalizing: "나눈 조각이 원본과 같은지 확인하고 있어요",
  },
  text: {
    reserved: "글자를 보내고 있어요",
    submitted: "새 글자를 그리고 있어요",
    finalizing: "새 글자를 확인하고 있어요",
  },
}

/** 말로 고치기의 진행 안내. 서버에서는 새 포스터(generate)와 같은 작업입니다. */
export const changeStages: Partial<Record<JobStatus, string>> = {
  reserved: "바꿀 자리를 찾고 있어요",
  submitted: "그림을 고치고 있어요",
  finalizing: "바뀐 부분만 합치고 있어요",
}

/** 지금 유료 작업을 할 수 없는 이유. 할 수 있으면 빈 글자 */
export function blockedBy(quota?: Quota) {
  if (!quota) return "아직 준비 중이에요."
  if (quota.remaining < 1) return "오늘 횟수를 모두 썼어요. 내일 다시 할 수 있어요."
  return quota.budgetLeft ? "" : "오늘 준비한 제작량이 끝났어요. 내일 다시 할 수 있어요."
}

export const file = (id: string, name: string) => `${api}/files/${id}/${name}`

/** 저장한 편집본 그림. 그 사이 편집 내용이 바뀌었으면 서버가 거절합니다. */
export const editedFile = (id: string, key: string, type: "png" | "webp") => file(id, `edited.${type}?v=${key}`)

export class Refused extends Error {}

/** 서버가 답한 거절(Refused)과 연결 문제를 구분합니다. 연결 문제면 접수됐는지 알 수 없습니다. */
export async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  let body
  try {
    response = await fetch(api + path, { cache: "no-store", ...init })
    body = await response.json()
  } catch {
    throw new Error("연결이 끊겼어요. 인터넷 연결을 확인해 주세요.")
  }
  if (response.status === 401) throw new Refused("로그인이 만료됐어요. 다시 로그인해 주세요.")
  if (!response.ok) throw new Refused(body?.error || "잠시 후 다시 시도해 주세요.")
  return body
}

export const sendJson = <T>(path: string, body: string, init: RequestInit = {}) =>
  call<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body, ...init })

/** 작업이 끝날 때까지 몇 초마다 묻습니다. 묻는 것은 무료입니다. */
export async function waitJob(id: string, onStage: (job: Job) => void, signal: AbortSignal): Promise<Job> {
  for (let misses = 0; ; ) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
    signal.throwIfAborted()
    try {
      const { job } = await call<{ job: Job }>("/jobs/" + id, { signal })
      misses = 0
      if (!stages[job.kind][job.status]) return job
      onStage(job)
    } catch (error) {
      signal.throwIfAborted()
      if (++misses >= 5) throw error
    }
  }
}
