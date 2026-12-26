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
const one = process.argv.includes("--one")
const ready = /^\d+$/.test(owner ?? "")
if (one && !ready) throw Error("허용 계정 한 명을 등록해 주세요.")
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
      CLICK_CREATIVE_DAILY_GENERATE: one ? "1" : "0",
      CLICK_CREATIVE_DAILY_SPLIT: "0",
      CLICK_CREATIVE_DAILY_TEXT: "0",
      CLICK_CREATIVE_DAILY_USD: one ? "0.25" : "0",
      CLICK_CREATIVE_LOCAL_AUDIT: one ? "yes" : "",
      CLICK_CREATIVE_LOCAL_ONCE: one ? "yes" : "",
      CLICK_APPROVED_IMAGE_CALLS: "0",
      CLICK_APPROVED_LAYER_CALLS: "0",
      CLICK_APPROVED_LLM_CALLS: "0",
    },
  },
)
child.on("exit", (code) => (process.exitCode = code ?? 1))
