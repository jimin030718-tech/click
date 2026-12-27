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
  if (env.CLICK_CREATIVE_STORAGE === "local" && !localEnabled(env)) return null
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

// 개발 PC에서만 명시적으로 사용한다. 운영 DB와 함께 설정하면 잘못된 조합으로 차단한다.
export function localEnabled(env: Env) {
  return env.NODE_ENV === "development" && !env.VERCEL && !env.VERCEL_ENV && !env.VERCEL_URL &&
    env.CLICK_CREATIVE_MODE === "development" && env.CLICK_CREATIVE_STORAGE === "local" &&
    !env.DATABASE_URL && !env.DATABASE_URL_UNPOOLED
}

export function hasLedger(env: Env) {
  return env.CLICK_CREATIVE_STORAGE === "local" ? localEnabled(env) : Boolean(env.DATABASE_URL)
}
export function isReady(env: Env) {
  return Boolean(env.FAL_KEY && hasLedger(env) && (localEnabled(env) || privateBlobToken(env)))
}
