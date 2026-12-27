// 개발 PC 전용. Next가 .env.local에서 운영 DB 값을 다시 읽지 않도록 빈 문자열로 고정한다.
import { spawn } from "node:child_process"
import { readFileSync, existsSync } from "node:fs"
import { parseEnv } from "node:util"
import { fileURLToPath } from "node:url"

const root = new URL("../../../", import.meta.url)
const local = parseEnv(readFileSync(new URL(".env.local", root), "utf8"))
const allow = new URL(".tmp-creative-local/owner.txt", root)
const owner = existsSync(allow)
  ? readFileSync(allow, "utf8").trim()
  : local.CLICK_CREATIVE_ALLOWED_USERS
if (
  process.env.VERCEL ||
  process.env.VERCEL_ENV ||
  process.env.NODE_ENV === "production" ||
  local.VERCEL ||
  local.VERCEL_ENV
)
  throw Error("로컬 개발 PC에서만 실행할 수 있습니다.")
if (
  !["AUTH_SECRET", "AUTH_KAKAO_ID", "AUTH_KAKAO_SECRET", "FAL_KEY"].every((k) =>
    local[k]?.trim(),
  )
)
  throw Error("로그인 또는 fal 설정이 없습니다.")
const resume = process.argv.includes("--resume17")
const one = resume || process.argv.includes("--one")
const freeform = process.argv.includes("--freeform")
const integration = process.argv.includes("--integration")
if (integration && (one || freeform)) throw Error("통합 검증은 단독 모드로 실행하세요.")
if (freeform && one) throw Error("자유 입력과 이전 실험 모드를 함께 사용할 수 없습니다.")
const ready = /^\d+$/.test(owner ?? "")
if ((one || freeform || integration) && !ready) throw Error("허용 계정 한 명을 등록해 주세요.")
let count = 0, spent = 0
if (freeform) {
  const { DatabaseSync } = await import("node:sqlite")
  const db = new DatabaseSync(fileURLToPath(new URL(".tmp-creative-local/jobs.sqlite", root)), { readOnly: true })
  const day = t => Math.floor((t + 9 * 3600000) / 86400000)
  try {
    for (const { body } of db.prepare("SELECT body FROM jobs").all()) {
      const job = JSON.parse(body)
      if (day(job.createdAt) !== day(Date.now()) || job.status === "cancelled") continue
      spent += job.costUsd ?? job.reservedUsd
      if (job.owner === owner && job.kind === "generate") count++
    }
  } finally { db.close() }
}
const origin = "http://localhost:3000"
const child = spawn(
  process.execPath,
  [
    fileURLToPath(new URL("node_modules/next/dist/bin/next", root)),
    "dev",
    "--webpack",
    "-p",
    "3000",
    "-H",
    "localhost",
  ],
  {
    cwd: fileURLToPath(root),
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_URL: "",
      DATABASE_URL_UNPOOLED: "",
      AUTH_URL: origin,
      AI_ALLOWED_ORIGINS: origin,
      CLICK_CREATIVE_STORAGE: "local",
      CLICK_CREATIVE_MODE: "development",
      CLICK_CREATIVE_ENGINE: "15c",
      CLICK_CREATIVE_ALLOWED_USERS: ready ? owner : "",
      CLICK_CREATIVE_RESUME17: resume ? "yes" : "",
      CLICK_CREATIVE_FREEFORM: freeform ? "yes" : "",
      CLICK_CREATIVE_INTEGRATION: integration ? "yes" : "",
      NEXT_PUBLIC_CLICK_LOCAL_STUDIO: integration ? "yes" : "",
      CLICK_CREATIVE_DAILY_GENERATE: integration ? "1" : freeform ? String(count + 1) : resume ? "2" : one ? "1" : "0",
      CLICK_CREATIVE_DAILY_SPLIT: integration ? "3" : "0",
      CLICK_CREATIVE_DAILY_TEXT: integration ? "6" : "0",
      // 기존 기획 실비와 새 예약액을 합쳐 센트 단위로 올림
      CLICK_CREATIVE_DAILY_USD: integration ? "5" : freeform ? (Math.ceil(spent * 100) / 100 + 0.25).toFixed(2) : resume ? "0.26" : one ? "0.25" : "0",
      CLICK_CREATIVE_LOCAL_AUDIT: one || freeform || integration ? "yes" : "",
      CLICK_CREATIVE_LOCAL_ONCE: one ? "yes" : "",
      CLICK_APPROVED_IMAGE_CALLS: "0",
      CLICK_APPROVED_LAYER_CALLS: "0",
      CLICK_APPROVED_LLM_CALLS: "0",
    },
  },
)
child.on("exit", (code) => (process.exitCode = code ?? 1))
