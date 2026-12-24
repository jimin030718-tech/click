// AI 포스터 결과를 Private Blob 저장소에 두는 도우미. ⚠️ 서버 코드에서만 import 하세요.
//
// CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN 이 없으면 null 을 돌려줍니다. 기존 Public 저장소의 토큰은 쓰지 않습니다.
// 주소를 화면에 주지 않고, 서버가 주인을 확인한 뒤 내용을 전달해야 합니다.
import { del, get, list, put } from "@vercel/blob"
import type { Job, Ledger } from "./ledger"
import { privateBlobToken, type Env } from "./settings"

const DAY_MS = 24 * 60 * 60 * 1000
export const KEEP_MS = 7 * DAY_MS
export const KEEP_PROJECTS = 5
// 기간이 끝날 때 진행 중이던 작업이 마저 저장할 수 있게 실제 삭제는 조금 늦춥니다.
const GRACE_MS = 60 * 60 * 1000

const TYPES = { png: "image/png", webp: "image/webp", jpg: "image/jpeg", json: "application/json" } as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const sdk = { put, get, list, del }

function folder(project: string) {
  if (!UUID.test(project)) throw new Error("잘못된 저장 위치예요.")
  return `creative/${project}/`
}

function locate(project: string, name: string) {
  const type = /^[a-z0-9-]{1,60}\.(png|webp|jpg|json)$/.exec(name)?.[1] as keyof typeof TYPES | undefined
  if (!type) throw new Error("잘못된 파일 이름이에요.")
  return { path: folder(project) + name, contentType: TYPES[type] }
}

export function createStorage(env: Env, blob: typeof sdk = sdk) {
  const token = privateBlobToken(env)
  if (!token) return null
  return {
    /** 같은 이름이 이미 있으면 실패합니다(원본 보호). 작업 상태 파일만 replace 로 덮어씁니다. */
    async save(project: string, name: string, body: Buffer | string, { replace = false } = {}) {
      const { path, contentType } = locate(project, name)
      await blob.put(path, body, {
        access: "private",
        token,
        contentType,
        addRandomSuffix: false,
        allowOverwrite: replace,
      })
    },
    async read(project: string, name: string) {
      const { path, contentType } = locate(project, name)
      const found = await blob.get(path, { access: "private", token, useCache: false })
      return found?.statusCode === 200 ? { stream: found.stream, contentType, size: found.blob.size } : null
    },
    async remove(project: string) {
      const { blobs } = await blob.list({ prefix: folder(project), token })
      if (blobs.length) await blob.del(blobs.map((item) => item.url), { token })
    },
  }
}

/** 저장한 파일을 통째로 읽습니다. 없으면 null */
export async function readAll(storage: Pick<CreativeStorage, "read">, project: string, name: string) {
  const file = await storage.read(project, name)
  return file && Buffer.from(await new Response(file.stream).arrayBuffer())
}

export type CreativeStorage = NonNullable<ReturnType<typeof createStorage>>

/** 7일이 지났거나, 주인이 지웠거나, 완성된 작업 중 최근 5개에 들지 않는 것 */
export function projectsToRemove(projects: Job[], now: number) {
  const kept = projects
    .filter((job) => job.status === "succeeded" && !job.hidden)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, KEEP_PROJECTS)
  return projects.filter(
    (job) =>
      job.hidden || now - job.createdAt > KEEP_MS + GRACE_MS || (job.status === "succeeded" && !kept.includes(job)),
  )
}

/** 새 포스터를 저장한 뒤에 부릅니다. 지우기에 실패해도 사용자의 작업은 막지 않고 다음에 다시 지웁니다. */
export async function cleanUp(ledger: Ledger, storage: CreativeStorage, userId: string, now = Date.now()) {
  let removed = 0
  try {
    const mine = projectsToRemove(await ledger.projects(userId), now)
    const old = await ledger.expired(KEEP_MS + GRACE_MS, 3)
    for (const job of new Map([...mine, ...old].map((item) => [item.id, item])).values()) {
      await storage.remove(job.project)
      await ledger.markPurged(job.id)
      removed++
    }
  } catch {
    console.error("creative cleanup failed", { removed })
  }
  return removed
}

/**
 * 하루 1번 도는 정리. 한 폴더를 못 지워도 나머지는 계속 지우고, 못 지운 것은 다음 날 다시 합니다.
 * 같은 때 두 번 불려도 이미 지운 폴더를 다시 지울 뿐이라 문제없습니다.
 */
export async function cleanAll(ledger: Ledger, storage: CreativeStorage, deadline = Date.now() + 40_000) {
  let removed = 0
  let failed = 0
  for (const job of await ledger.expired(KEEP_MS + GRACE_MS, 300)) {
    if (Date.now() > deadline) break
    try {
      await storage.remove(job.project)
      await ledger.markPurged(job.id)
      removed++
    } catch {
      failed++
    }
  }
  return { removed, failed }
}
