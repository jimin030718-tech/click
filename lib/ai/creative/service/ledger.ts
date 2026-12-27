// AI 포스터 작업 장부. ⚠️ 서버 코드에서만 import 하세요.
//
// 기존 ai_usage 표를 구조 변경 없이 씁니다. 작업 1개 = 한 줄이고, detail 칸에 상태와 비용을 JSON으로 적습니다.
// feature 이름이 "creative-"로 시작해서 기존 AI 3종의 횟수와 섞이지 않습니다.
// 메모 원문, 사진, 프롬프트는 적지 않습니다.
import type { NeonQueryFunction } from "@neondatabase/serverless"
import type { transaction as dbTransaction } from "@/lib/db"
import type { CreativeKind } from "./costs"
import type { CreativeEnvironment } from "./settings"

// reserved  비용만 예약함          submitted 공급자가 접수함
// finalizing 결과를 받아 저장하는 중 (한 요청만 맡음)
// succeeded 완료                   failed    비용이 든 실패
// cancelled 비용 없이 취소(횟수·예산을 돌려줌)
// unknown   결과를 모름. 돈이 들었을 수 있어 예약액을 유지함
export type JobStatus = "reserved" | "submitted" | "finalizing" | "succeeded" | "failed" | "cancelled" | "unknown"

export type JobDetail = {
  v: 1
  env: CreativeEnvironment
  key: string
  status: JobStatus
  reservedUsd: number
  costUsd: number | null
  /** 저장 폴더 이름(무작위). 분리·글자 수정은 처음 생성한 작업과 같은 폴더를 씁니다. */
  project: string
  /** 처음 생성한 작업의 번호. 생성 작업이면 null */
  parent: string | null
  providerId: string | null
  /** 이미지보다 먼저 쓴 기획 비용. 마지막에 이미지 비용과 더합니다. */
  planUsd?: number | null
  /** 실패 이유의 짧은 이름. 사용자가 적은 내용은 넣지 않습니다. */
  reason?: string
  /** 마무리를 맡은 시각(초) */
  claimedAt?: number
  purged?: true
  /** 주인이 지운 포스터. 파일까지 지워지면 purged 도 붙습니다. */
  hidden?: true
}

export type Job = JobDetail & { id: string; kind: CreativeKind; createdAt: number }

export type ReserveInput = {
  userId: string
  kind: CreativeKind
  key: string
  project: string
  parent: string | null
  reserveUsd: number
  dailyLimit: number
  budgetUsd: number
}

export type ReserveResult =
  | { result: "reserved" | "duplicate"; job: Job }
  | { result: "busy" | "limit" | "budget" }

export type Usage = {
  approved?: boolean
  used: Record<CreativeKind, number>
  spentUsd: number
  /** 아직 끝나지 않은 최근 작업. 오래 멈춘 작업도 마저 확인할 수 있게 포함합니다. */
  active: Job | null
}

export type Ledger = {
  reserve(input: ReserveInput): Promise<ReserveResult>
  /** 주인이 아니면 없는 작업과 똑같이 null */
  get(userId: string, id: string): Promise<Job | null>
  usage(userId: string): Promise<Usage>
  /** 지금 상태가 from 중 하나일 때만 바꿉니다. 이미 끝난 작업이면 false */
  update(
    userId: string,
    id: string,
    from: readonly JobStatus[],
    patch: Partial<Pick<JobDetail, "status" | "costUsd" | "providerId" | "planUsd" | "reason">>,
  ): Promise<boolean>
  /** 마무리를 혼자 맡습니다. 이미 맡은 요청이 있으면 false, 그 요청이 3분 넘게 멈췄으면 이어받습니다. */
  claim(userId: string, id: string): Promise<boolean>
  /** 이 포스터로 시작한 분리와 글자 수정 (최신순) */
  children(userId: string, parentId: string): Promise<Job[]>
  /** 이 사람의 지우지 않은 작업 폴더 (최신순) */
  projects(userId: string): Promise<Job[]>
  /** 주인이 지웁니다. 이 포스터로 진행 중인 작업이 있거나 내 포스터가 아니면 false */
  hide(userId: string, id: string): Promise<boolean>
  /** 보관 기간이 지났거나 주인이 지웠는데 파일이 남은 작업 폴더 (모든 사람, 오래된 순) */
  expired(olderThanMs: number, limit: number): Promise<Job[]>
  markPurged(id: string): Promise<void>
}

/** 이 시간이 지나도 안 끝난 작업은 새 작업을 막지 않습니다. 예약액은 그대로 남습니다. */
export const ACTIVE_MS = 30 * 60 * 1000
const ACTIVE_SECONDS = ACTIVE_MS / 1000
export const CLAIM_MS = 3 * 60 * 1000
const CLAIM_SECONDS = CLAIM_MS / 1000
export const isUnfinished = (status: JobStatus) =>
  status === "reserved" || status === "submitted" || status === "finalizing"
// 같은 잠금을 쓰는 예약끼리만 한 줄로 섭니다. (숫자는 이 기능 전용 임의 값)
const LOCK_ID = 1212202612

type Sql = NeonQueryFunction<false, false>
type Row = Record<string, unknown>

function toJob(row: Row): Job {
  return {
    ...(JSON.parse(String(row.detail)) as JobDetail),
    id: String(row.id),
    kind: String(row.feature).slice("creative-".length) as CreativeKind,
    createdAt: Number(row.at) * 1000,
  }
}

export function createLedger(
  db: { sql: Sql; transaction: typeof dbTransaction },
  environment: CreativeEnvironment,
): Ledger {
  const { sql, transaction } = db
  // CASE 로 감싸서 다른 기능이 detail 에 적은 일반 글자는 JSON 으로 읽지 않습니다.
  return {
    async reserve(input) {
      const { userId, key, reserveUsd, dailyLimit, budgetUsd } = input
      const feature = `creative-${input.kind}`
      const detail: JobDetail = {
        v: 1,
        env: environment,
        key,
        status: "reserved",
        reservedUsd: reserveUsd,
        costUsd: null,
        project: input.project,
        parent: input.parent,
        providerId: null,
      }
      // 상태 계산은 INSERT 와 이유 확인에서 똑같이 써야 해서 한 곳에 둡니다.
      type Tx = Parameters<Parameters<typeof dbTransaction>[0]>[0]
      const facts = (tx: Tx) => tx`
        SELECT
          count(*) FILTER (WHERE kakao_id = ${userId} AND d->>'key' = ${key}) AS same_key,
          count(*) FILTER (WHERE kakao_id = ${userId}
            AND d->>'status' IN ('reserved', 'submitted', 'finalizing')
            AND created_at > now() - make_interval(secs => ${ACTIVE_SECONDS}::int)) AS active,
          count(*) FILTER (WHERE kakao_id = ${userId} AND feature = ${feature}
            AND today AND d->>'status' <> 'cancelled') AS used,
          coalesce(sum(coalesce((d->>'costUsd')::numeric, (d->>'reservedUsd')::numeric))
            FILTER (WHERE today AND d->>'status' <> 'cancelled'), 0) AS spent
        FROM (
          SELECT kakao_id, feature, created_at,
            CASE WHEN feature LIKE 'creative-%' THEN detail::jsonb END AS d,
            created_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul') AS today
          FROM ai_usage
          WHERE feature IN ('creative-generate', 'creative-split', 'creative-text')
        ) jobs`

      const results = await transaction((tx) => [
        // ① 잠금은 꼭 별도 문장이어야 다음 문장이 앞사람의 예약까지 봅니다.
        tx`SELECT pg_advisory_xact_lock(${LOCK_ID}::bigint)`,
        // ② 새 DB 에서도 기록할 수 있게 회원 줄을 준비합니다. 이미 있으면 그대로 둡니다.
        tx`INSERT INTO users (kakao_id) VALUES (${userId}) ON CONFLICT (kakao_id) DO NOTHING`,
        // ③ 모든 조건이 맞을 때만 예약합니다.
        tx`
          INSERT INTO ai_usage (kakao_id, feature, detail)
          SELECT ${userId}, ${feature}, ${JSON.stringify(detail)}
          FROM (${facts(tx)}) f
          WHERE f.same_key = 0 AND f.active = 0
            AND f.used < ${dailyLimit}::int
            AND f.spent + ${reserveUsd}::numeric <= ${budgetUsd}::numeric
          RETURNING id::text AS id, feature, detail, extract(epoch FROM created_at)::float8 AS at`,
        // ④ 예약하지 못했을 때 이유를 알려 주기 위한 값
        tx`
          SELECT f.active::int AS active, f.used::int AS used,
            (f.spent + ${reserveUsd}::numeric > ${budgetUsd}::numeric)::int AS over
          FROM (${facts(tx)}) f`,
        tx`
          SELECT id::text AS id, feature, detail, extract(epoch FROM created_at)::float8 AS at
          FROM ai_usage
          WHERE kakao_id = ${userId}
            AND CASE WHEN feature LIKE 'creative-%' THEN detail::jsonb->>'key' = ${key} ELSE false END
          ORDER BY id LIMIT 1`,
      ])
      const [, , inserted, state, existing] = results as Row[][]
      if (inserted[0]) return { result: "reserved", job: toJob(inserted[0]) }
      if (existing[0]) return { result: "duplicate", job: toJob(existing[0]) }
      if (Number(state[0].active) > 0) return { result: "busy" }
      if (Number(state[0].used) >= dailyLimit) return { result: "limit" }
      if (Number(state[0].over) > 0) return { result: "budget" }
      // ③과 ④ 사이에 앞 작업이 막 끝난 경우. 막힌 이유는 진행 중인 작업이었습니다.
      return { result: "busy" }
    },

    async get(userId, id) {
      const rows = await sql`
        SELECT id::text AS id, feature, detail, extract(epoch FROM created_at)::float8 AS at
        FROM ai_usage
        WHERE id = ${id}::bigint AND kakao_id = ${userId}
          AND CASE WHEN feature LIKE 'creative-%' THEN detail::jsonb->>'env' = ${environment} ELSE false END`
      return rows[0] ? toJob(rows[0]) : null
    },

    async usage(userId) {
      const [totals, mine] = (await transaction((tx) => [
        tx`
          SELECT coalesce(sum(coalesce((d->>'costUsd')::numeric, (d->>'reservedUsd')::numeric)), 0)::float8 AS spent
          FROM (
            SELECT CASE WHEN feature LIKE 'creative-%' THEN detail::jsonb END AS d
            FROM ai_usage
            WHERE feature IN ('creative-generate', 'creative-split', 'creative-text')
              AND created_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul')
          ) jobs
          WHERE d->>'status' <> 'cancelled'`,
        tx`
          SELECT id::text AS id, feature, detail, extract(epoch FROM created_at)::float8 AS at,
            created_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul') AS today
          FROM ai_usage
          WHERE kakao_id = ${userId}
            AND feature IN ('creative-generate', 'creative-split', 'creative-text')
            AND created_at > now() - interval '25 hours'
          ORDER BY id DESC`,
      ])) as Row[][]
      const used = { generate: 0, split: 0, text: 0 }
      let active: Job | null = null
      for (const row of mine) {
        const job = toJob(row)
        if (row.today && job.status !== "cancelled") used[job.kind]++
        if (isUnfinished(job.status)) active ??= job
      }
      return { used, spentUsd: Number(totals[0].spent), active }
    },

    async update(userId, id, from, patch) {
      const rows = await sql`
        UPDATE ai_usage SET detail = (detail::jsonb || ${JSON.stringify(patch)}::jsonb)::text
        WHERE id = ${id}::bigint AND kakao_id = ${userId}
          AND CASE WHEN feature LIKE 'creative-%'
            THEN detail::jsonb->>'env' = ${environment}
              AND detail::jsonb->>'status' = ANY(string_to_array(${from.join(",")}, ','))
            ELSE false END
        RETURNING id`
      return rows.length === 1
    },

    async claim(userId, id) {
      const rows = await sql`
        UPDATE ai_usage SET detail = (detail::jsonb ||
          jsonb_build_object('status', 'finalizing', 'claimedAt', floor(extract(epoch FROM now()))))::text
        WHERE id = ${id}::bigint AND kakao_id = ${userId}
          AND CASE WHEN feature LIKE 'creative-%'
            THEN detail::jsonb->>'env' = ${environment}
              AND (detail::jsonb->>'status' = 'submitted'
                OR (detail::jsonb->>'status' = 'finalizing'
                  AND (detail::jsonb->>'claimedAt')::numeric < extract(epoch FROM now()) - ${CLAIM_SECONDS}::int))
            ELSE false END
        RETURNING id`
      return rows.length === 1
    },

    async children(userId, parentId) {
      const rows = await sql`
        SELECT id::text AS id, feature, detail, extract(epoch FROM created_at)::float8 AS at
        FROM ai_usage
        WHERE kakao_id = ${userId}
          AND CASE WHEN feature IN ('creative-split', 'creative-text')
            THEN detail::jsonb->>'env' = ${environment} AND detail::jsonb->>'parent' = ${parentId}
            ELSE false END
        ORDER BY id DESC`
      return rows.map(toJob)
    },

    async projects(userId) {
      const rows = await sql`
        SELECT id::text AS id, feature, detail, extract(epoch FROM created_at)::float8 AS at
        FROM ai_usage
        WHERE kakao_id = ${userId} AND feature = 'creative-generate'
          AND CASE WHEN feature LIKE 'creative-%'
            THEN detail::jsonb->>'env' = ${environment}
              AND detail::jsonb->>'status' <> 'cancelled'
              AND detail::jsonb->'purged' IS NULL
            ELSE false END
        ORDER BY id DESC`
      return rows.map(toJob)
    },

    async hide(userId, id) {
      // 예약과 같은 잠금을 써서, 지우는 순간에 분리나 글자 수정이 새로 시작되지 않게 합니다.
      const [, rows] = (await transaction((tx) => [
        tx`SELECT pg_advisory_xact_lock(${LOCK_ID}::bigint)`,
        tx`
          UPDATE ai_usage SET detail = (detail::jsonb || '{"hidden":true}'::jsonb)::text
          WHERE id = ${id}::bigint AND kakao_id = ${userId} AND feature = 'creative-generate'
            AND CASE WHEN feature LIKE 'creative-%'
              THEN detail::jsonb->>'env' = ${environment} AND detail::jsonb->>'status' = 'succeeded'
              ELSE false END
            AND NOT EXISTS (
              SELECT 1 FROM ai_usage child
              WHERE child.kakao_id = ${userId}
                AND CASE WHEN child.feature IN ('creative-split', 'creative-text')
                  THEN child.detail::jsonb->>'parent' = ${id}
                    AND child.detail::jsonb->>'status' IN ('reserved', 'submitted', 'finalizing')
                    AND (child.created_at > now() - make_interval(secs => ${ACTIVE_SECONDS}::int)
                      OR (child.detail::jsonb->>'claimedAt')::numeric
                        > extract(epoch FROM now()) - ${CLAIM_SECONDS}::int)
                  ELSE false END)
          RETURNING id`,
      ])) as Row[][]
      return rows.length === 1
    },

    async expired(olderThanMs, limit) {
      const rows = await sql`
        SELECT id::text AS id, feature, detail, extract(epoch FROM created_at)::float8 AS at
        FROM ai_usage
        WHERE feature = 'creative-generate'
          AND CASE WHEN feature LIKE 'creative-%'
            THEN detail::jsonb->>'env' = ${environment}
              AND detail::jsonb->>'status' <> 'cancelled'
              AND detail::jsonb->'purged' IS NULL
              AND (created_at < now() - make_interval(secs => ${Math.round(olderThanMs / 1000)}::int)
                OR detail::jsonb->'hidden' IS NOT NULL)
            ELSE false END
        ORDER BY id LIMIT ${limit}::int`
      return rows.map(toJob)
    },

    async markPurged(id) {
      await sql`
        UPDATE ai_usage SET detail = (detail::jsonb || '{"purged":true}'::jsonb)::text
        WHERE id = ${id}::bigint AND feature = 'creative-generate'`
    },
  }
}
