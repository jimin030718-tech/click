// 내 PC에서 AI 포스터를 실제로 시험할 때만 쓰는 실행 스크립트입니다. ⚠️ 켠 뒤 화면에서 만들면 비용이 듭니다.
//
//   켜기:  node lib/ai/creative/phase12Local.mjs     끄기:  Ctrl + C
//
// 회원·장부 DB는 .env.phase12-test.local 의 시험용만 씁니다. 운영 DB인지 의심되면 서버를 켜지 않습니다.
// 비밀 값, 회원번호, DB 주소는 출력하지 않습니다. .env.local 은 읽기만 합니다.
import { spawn } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { parseEnv } from "node:util"
import { isReady, readSettings } from "./service/settings.ts"

const ROOT = new URL("../../../", import.meta.url)
const TEST_FILE = ".env.phase12-test.local"
const FROM_TEST_FILE = ["DATABASE_URL", "CLICK_CREATIVE_ALLOWED_USERS", "CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN"]
const FROM_LOCAL_FILE = ["DATABASE_URL", "FAL_KEY", "AUTH_SECRET", "AUTH_KAKAO_ID", "AUTH_KAKAO_SECRET"]

/** 화면에 그대로 보여 줘도 되는 이유. 값은 절대 넣지 않습니다. */
export class StopError extends Error {}

/** 풀러 주소와 직접 주소는 같은 DB이므로 같은 이름으로 맞춥니다. */
export function dbHost(value) {
  const host = URL.parse(value ?? "")?.hostname.toLowerCase().replace("-pooler.", ".")
  if (!host) throw new StopError("DB 주소를 읽을 수 없어 운영 DB인지 비교하지 못했어요.")
  return host
}

function requireNames(values, names, file) {
  const missing = names.filter((name) => !values[name]?.trim())
  if (missing.length) throw new StopError(`${file} 에 빠진 이름이 있어요: ${missing.join(", ")}`)
}

/** 서버에 넘길 환경 변수를 만듭니다. 하나라도 이상하면 StopError. 어디에도 연결하지 않습니다. */
export function prepareEnv(localText, testText, shell = {}) {
  if (testText === null) throw new StopError(`${TEST_FILE} 파일이 없어요.`)
  if (localText === null) throw new StopError(".env.local 이 없어 운영 DB와 비교할 수 없어요.")
  const read = (text) => parseEnv(text.replace(/^\uFEFF/, ""))
  const local = read(localText)
  const test = read(testText)

  // 운영 DB인지부터 확인합니다.
  requireNames(test, ["DATABASE_URL"], TEST_FILE)
  requireNames(local, ["DATABASE_URL"], ".env.local")
  const testHost = dbHost(test.DATABASE_URL)
  if ([local.DATABASE_URL, local.DATABASE_URL_UNPOOLED].filter(Boolean).some((url) => dbHost(url) === testHost))
    throw new StopError("시험용 DB 주소가 운영 DB와 같은 곳이에요.")
  requireNames(test, FROM_TEST_FILE, TEST_FILE)
  requireNames(local, FROM_LOCAL_FILE, ".env.local")

  // 터미널에 남아 있던 예전 설정이 .env.local 이나 아래 값을 이기지 않게 지웁니다.
  const env = Object.fromEntries(
    Object.entries(shell).filter(([name]) => {
      const key = name.toUpperCase()
      return !(key in local) && !/^(CLICK_|VERCEL|AUTH_|NEXTAUTH_|AI_ALLOWED_ORIGINS$|NODE_ENV$|NODE_OPTIONS$)/.test(key)
    }),
  )
  Object.assign(env, {
    DATABASE_URL: test.DATABASE_URL,
    DATABASE_URL_UNPOOLED: test.DATABASE_URL, // 운영 주소가 서버 안에 아예 들어오지 않게
    FAL_KEY: local.FAL_KEY,
    CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN: test.CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN,
    CLICK_CREATIVE_ALLOWED_USERS: test.CLICK_CREATIVE_ALLOWED_USERS,
    CLICK_CREATIVE_MODE: "development",
    CLICK_CREATIVE_DAILY_GENERATE: "3",
    CLICK_CREATIVE_DAILY_SPLIT: "1",
    CLICK_CREATIVE_DAILY_TEXT: "3",
    CLICK_CREATIVE_DAILY_USD: "2",
    AI_ALLOWED_ORIGINS: "http://localhost:3000",
    // 서버가 실제로 DB에 연결할 때마다 시험용인지 다시 확인합니다.
    CLICK_PHASE12_DB_HOST: testHost,
    NODE_OPTIONS: `--import=${new URL("./phase12LocalGuard.mjs", import.meta.url).href}`,
  })
  if (!readSettings(env).allowedUsers.size)
    throw new StopError("CLICK_CREATIVE_ALLOWED_USERS 는 카카오 회원번호(숫자)를 쉼표로 이어 적어야 해요.")
  if (!isReady({ ...env, BLOB_READ_WRITE_TOKEN: local.BLOB_READ_WRITE_TOKEN }))
    throw new StopError("CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN 이 기존 Public 저장소의 토큰이에요. Private 저장소의 토큰을 넣어 주세요.")
  return env
}

/** 3000번이 이미 쓰이고 있으면 다른 번호로 옮기지 않고 멈춥니다(카카오 로그인 주소가 3000번이라서). */
export function startServer(env) {
  const next = fileURLToPath(new URL("node_modules/next/dist/bin/next", ROOT))
  return spawn(process.execPath, [next, "dev", "--webpack", "-p", "3000", "-H", "localhost"], {
    cwd: fileURLToPath(ROOT),
    env,
    stdio: "inherit",
  })
}

if (import.meta.main) {
  const readText = (name) => {
    const file = new URL(name, ROOT)
    return existsSync(file) ? readFileSync(file, "utf8") : null
  }
  try {
    const env = prepareEnv(readText(".env.local"), readText(TEST_FILE), process.env)
    console.log("시험용 DB로 켭니다. 하루 한도: 생성 3, 분리 1, 글자 수정 3, 합계 $2")
    console.log("http://localhost:3000/new 를 여세요. 끄려면 Ctrl + C 를 누르세요.")
    process.on("SIGINT", () => {}) // 서버가 먼저 정리하고 꺼지게 기다립니다.
    startServer(env).on("exit", (code) => process.exit(code ?? 0))
  } catch (error) {
    console.error(`서버를 켜지 않았어요. ${error instanceof StopError ? error.message : "설정을 읽지 못했어요."}`)
    process.exitCode = 1
  }
}
