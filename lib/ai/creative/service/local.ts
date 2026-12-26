// 서버 전용. 파일은 public 외부에 저장하고 소유권 판단은 기존 service에 맡긴다.
import { mkdirSync, lstatSync } from "node:fs"
import {
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
  link,
  unlink,
  lstat,
} from "node:fs/promises"
import { join } from "node:path"
import { randomUUID } from "node:crypto"
import {
  ACTIVE_MS,
  CLAIM_MS,
  isUnfinished,
  type Job,
  type Ledger,
  type Usage,
} from "./ledger"
import { locate, type CreativeStorage } from "./storage"
import { localEnabled, type Env } from "./settings"

type Row = Job & { owner: string }
const day = (time: number) => Math.floor((time + 9 * 3600000) / 86400000)

// 각 트랜잭션은 동기적으로 끝낸다. 별도 Next worker에서도 같은 쓰기 잠금을 사용한다.
function localLedger(path: string, once: boolean, now: () => number): Ledger {
  function transaction<T>(
    work: (rows: Row[], time: number) => T,
    write = false,
  ): T {
    const { DatabaseSync } = process.getBuiltinModule(
      "node:sqlite",
    ) as typeof import("node:sqlite")
    const db = new DatabaseSync(path)
    try {
      db.exec(
        "PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, body TEXT NOT NULL);",
      )
      db.exec(write ? "BEGIN IMMEDIATE" : "BEGIN")
      const records = db.prepare("SELECT body FROM jobs ORDER BY id").all()
      const rows = records.map((r) => JSON.parse(String(r.body)) as Row)
      const result = work(rows, now())
      if (write) {
        const put = db.prepare(
          "INSERT OR REPLACE INTO jobs(id,body) VALUES (?,?)",
        )
        rows.forEach((row, i) => {
          const body = JSON.stringify(row)
          if (records[i]?.body !== body) put.run(Number(row.id), body)
        })
      }
      db.exec("COMMIT")
      return result
    } finally {
      db.close()
    }
  }
  function totals(rows: Row[], time: number, owner: string): Usage {
    const used = { generate: 0, split: 0, text: 0 }
    let spentUsd = 0,
      active: Job | null = null
    for (const row of rows) {
      if (
        row.owner === owner &&
        isUnfinished(row.status) &&
        time - row.createdAt < 25 * 3600000
      )
        active = row
      if (day(row.createdAt) !== day(time) || row.status === "cancelled")
        continue
      spentUsd += row.costUsd ?? row.reservedUsd
      if (row.owner === owner) used[row.kind]++
    }
    if (once && rows.length) used.generate = Math.max(1, used.generate)
    return { used, spentUsd, active }
  }
  const find = (rows: Row[], owner: string, id: string) =>
    rows.find((r) => r.owner === owner && r.id === id)
  return {
    async reserve(input) {
      return transaction<Awaited<ReturnType<Ledger["reserve"]>>>(
        (rows, time) => {
          const owner = input.userId
          const same = rows.find(
            (r) => r.owner === owner && r.key === input.key,
          )
          if (same) return { result: "duplicate", job: same }
          if (once && (rows.length || input.kind !== "generate"))
            return { result: "limit" }
          const { active, spentUsd, used } = totals(rows, time, owner)
          if (active && time - active.createdAt < ACTIVE_MS)
            return { result: "busy" }
          if (used[input.kind] >= input.dailyLimit) return { result: "limit" }
          if (spentUsd + input.reserveUsd > input.budgetUsd + 1e-9)
            return { result: "budget" }
          const job: Row = {
            owner,
            id: String(rows.length + 1),
            v: 1,
            env: "development",
            kind: input.kind,
            key: input.key,
            status: "reserved",
            reservedUsd: input.reserveUsd,
            costUsd: null,
            project: input.project,
            parent: input.parent,
            providerId: null,
            createdAt: time,
          }
          rows.push(job)
          return { result: "reserved", job }
        },
        true,
      )
    },
    async get(owner, id) {
      return transaction((rows) => find(rows, owner, id) ?? null)
    },
    async usage(owner) {
      return transaction((rows, t) => totals(rows, t, owner))
    },
    async update(owner, id, from, patch) {
      return transaction((rows) => {
        const job = find(rows, owner, id)
        if (!job || !from.includes(job.status)) return false
        Object.assign(job, patch)
        return true
      }, true)
    },
    async claim(owner, id) {
      return transaction((rows, t) => {
        const job = find(rows, owner, id)
        if (
          !job ||
          !(
            job.status === "submitted" ||
            (job.status === "finalizing" &&
              t - (job.claimedAt ?? 0) * 1000 > CLAIM_MS)
          )
        )
          return false
        job.status = "finalizing"
        job.claimedAt = t / 1000
        return true
      }, true)
    },
    async children(owner, parent) {
      return transaction((rows) =>
        rows.filter((r) => r.owner === owner && r.parent === parent).reverse(),
      )
    },
    async projects(owner) {
      return transaction((rows) =>
        rows
          .filter(
            (r) =>
              r.owner === owner &&
              r.kind === "generate" &&
              !r.purged &&
              r.status !== "cancelled",
          )
          .reverse(),
      )
    },
    async hide(owner, id) {
      return transaction((rows, t) => {
        const job = find(rows, owner, id)
        if (
          !job ||
          job.kind !== "generate" ||
          job.status !== "succeeded" ||
          rows.some(
            (r) =>
              r.owner === owner &&
              r.parent === id &&
              isUnfinished(r.status) &&
              (t - r.createdAt < ACTIVE_MS ||
                t - (r.claimedAt ?? 0) * 1000 < CLAIM_MS),
          )
        )
          return false
        job.hidden = true
        return true
      }, true)
    },
    async expired(age, limit) {
      return transaction((rows, t) =>
        rows
          .filter(
            (r) =>
              r.kind === "generate" &&
              !r.purged &&
              r.status !== "cancelled" &&
              (r.hidden || t - r.createdAt > age),
          )
          .slice(0, limit),
      )
    },
    async markPurged(id) {
      transaction((rows) => {
        const row = rows.find((r) => r.id === id)
        if (row) row.purged = true
      }, true)
    },
  }
}

export function openLocal(env: Env, base = process.cwd(), now = Date.now) {
  if (!localEnabled(env)) throw Error("로컬 보관 비활성")
  const root = join(base, ".tmp-creative-local")
  mkdirSync(root, { recursive: true, mode: 0o700 })
  if (!lstatSync(root).isDirectory()) throw Error("로컬 경로 오류")
  const directory = async (project: string, create = false) => {
    locate(project, "project.json")
    const dir = join(root, project)
    if (create) await mkdir(dir, { recursive: true, mode: 0o700 })
    if (!(await lstat(dir)).isDirectory()) throw Error("프로젝트 경로 오류")
    return dir
  }
  const missing = (e: unknown) =>
    (e as NodeJS.ErrnoException)?.code === "ENOENT"
  const storage: CreativeStorage = {
    async save(project, name, body, { replace = false } = {}) {
      locate(project, name)
      const dir = await directory(project, true)
      const file = join(dir, name),
        tmp = join(dir, randomUUID() + ".tmp")
      await writeFile(tmp, body, { flag: "wx", mode: 0o600 })
      try {
        if (replace) await rename(tmp, file)
        else await link(tmp, file)
      } finally {
        await unlink(tmp).catch((e) => {
          if (!missing(e)) throw e
        })
      }
    },
    async read(project, name) {
      const { contentType } = locate(project, name)
      try {
        const file = join(await directory(project), name)
        if (!(await lstat(file)).isFile()) throw Error("파일 경로 오류")
        const data = await readFile(file)
        return {
          contentType,
          size: data.length,
          stream: new Blob([new Uint8Array(data)]).stream(),
        }
      } catch (e) {
        if (missing(e)) return null
        throw e
      }
    },
    async remove(project) {
      try {
        await rm(await directory(project), { recursive: true, force: true })
      } catch (e) {
        if (!missing(e)) throw e
      }
    },
  }
  return {
    storage,
    ledger: localLedger(
      join(root, "jobs.sqlite"),
      env.CLICK_CREATIVE_LOCAL_ONCE === "yes",
      now,
    ),
  }
}
