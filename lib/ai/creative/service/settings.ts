// AI 포스터 기능의 설정. 값이 없거나 잘못되면 항상 "닫힘"입니다.
import type { CreativeKind } from "./costs"

export type Env = Readonly<Record<string, string | undefined>>
export type CreativeEnvironment = "development" | "preview" | "production"

/** 지금 실제로 돌고 있는 환경. 배포가 아닌 `next start`처럼 알 수 없으면 null */
export function currentEnvironment(env: Env): CreativeEnvironment | null {
  if (env.VERCEL || env.VERCEL_ENV) {
    const name = env.VERCEL_ENV
    return name === "production" || name === "preview" || name === "development" ? name : null
  }
  return env.NODE_ENV === "development" ? "development" : null
}

/** 스위치에 적힌 이름과 실제 환경이 같을 때만 그 환경을 돌려줍니다. */
export function enabledEnvironment(env: Env): CreativeEnvironment | null {
  const current = currentEnvironment(env)
  return current !== null && env.CLICK_CREATIVE_MODE === current ? current : null
}

const count = (value?: string) => (/^\d{1,3}$/.test(value ?? "") ? Number(value) : 0)

export function readSettings(env: Env) {
  const budget = env.CLICK_CREATIVE_DAILY_USD ?? ""
  return {
    allowedUsers: new Set(
      (env.CLICK_CREATIVE_ALLOWED_USERS ?? "")
        .split(",")
        .map((id) => id.trim())
        .filter((id) => /^\d+$/.test(id)),
    ),
    limits: {
      generate: count(env.CLICK_CREATIVE_DAILY_GENERATE),
      split: count(env.CLICK_CREATIVE_DAILY_SPLIT),
      text: count(env.CLICK_CREATIVE_DAILY_TEXT),
    } satisfies Record<CreativeKind, number>,
    budgetUsd: /^\d{1,3}(\.\d{1,2})?$/.test(budget) ? Number(budget) : 0,
  }
}

// 토큰 모양: vercel_blob_rw_저장소이름_비밀값
const storeOf = (token?: string) => /^vercel_blob_rw_([^_]+)_/.exec(token ?? "")?.[1]

/** Private 저장소 토큰. 기존 Public 저장소를 가리키면 쓰지 않습니다. */
export function privateBlobToken(env: Env) {
  const token = env.CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN
  if (!token || token === env.BLOB_READ_WRITE_TOKEN) return null
  const store = storeOf(token)
  return store && store === storeOf(env.BLOB_READ_WRITE_TOKEN) ? null : token
}

/** 유료 작업에 필요한 연결이 모두 있는지. DB가 없으면 통과가 아니라 차단입니다. */
export function isReady(env: Env) {
  return Boolean(env.FAL_KEY && env.DATABASE_URL && privateBlobToken(env))
}
