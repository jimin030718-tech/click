// 내 PC 실행 스크립트의 안전장치. 가짜 주소만 쓰고 어디에도 연결하지 않습니다.
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { test } from "node:test"
import { prepareEnv, StopError } from "./phase12Local.mjs"

const PROD = "postgresql://u:prod-secret@ep-prod-1.example.test/db"
const TEST = "postgresql://u:test-secret@ep-test-1-pooler.example.test/db"
const text = (values) => Object.entries(values).map(([name, value]) => `${name}="${value}"`).join("\n")
const local = (extra) => text({
  DATABASE_URL: PROD, FAL_KEY: "fal-local", AUTH_SECRET: "a", AUTH_KAKAO_ID: "b", AUTH_KAKAO_SECRET: "c",
  BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_public_x", ...extra,
})
const trial = (extra) => text({
  DATABASE_URL: TEST, CLICK_CREATIVE_ALLOWED_USERS: "123456789",
  CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_private_y", ...extra,
})
const stops = (localText, testText, pattern) =>
  assert.throws(() => prepareEnv(localText, testText), (error) => {
    assert.ok(error instanceof StopError)
    assert.match(error.message, pattern)
    assert.doesNotMatch(error.message, /secret|example\.test|123456789|vercel_blob/)
    return true
  })

test("운영 DB와 같거나 비교할 수 없으면 멈춰요", () => {
  stops(local(), trial({ DATABASE_URL: PROD }), /운영 DB와 같은/)
  stops(local(), trial({ DATABASE_URL: PROD.replace("ep-prod-1", "EP-PROD-1-pooler") }), /운영 DB와 같은/)
  stops(local({ DATABASE_URL_UNPOOLED: TEST.replace("-pooler", "") }), trial(), /운영 DB와 같은/)
  stops(local({ DATABASE_URL: "" }), trial(), /DATABASE_URL/)
  stops(local({ DATABASE_URL: "secret" }), trial(), /비교하지 못했/)
  stops(local(), trial({ DATABASE_URL: "secret" }), /비교하지 못했/)
  stops(null, trial(), /비교할 수 없/)
  stops(local(), null, /파일이 없/)
})

test("빠진 이름만 알려 주고 멈춰요", () => {
  stops(local(), text({ DATABASE_URL: TEST }), /CLICK_CREATIVE_ALLOWED_USERS, CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN$/)
  stops(local({ FAL_KEY: "" }), trial(), /FAL_KEY$/)
  stops(local(), trial({ CLICK_CREATIVE_ALLOWED_USERS: "나" }), /숫자/)
  stops(local(), trial({ CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_public_z" }), /Public/)
})

test("시험용 값이 이기고 터미널에 남은 설정은 지워요", () => {
  const env = prepareEnv(local(), trial(), {
    PATH: "p", FAL_KEY: "old", DATABASE_URL: PROD, VERCEL_ENV: "production", NODE_ENV: "production",
    CLICK_PHASE9: "live", CLICK_CREATIVE_DAILY_USD: "99", AUTH_URL: "https://other.test",
  })
  assert.equal(env.PATH, "p")
  assert.deepEqual([env.DATABASE_URL, env.DATABASE_URL_UNPOOLED, env.FAL_KEY], [TEST, TEST, "fal-local"])
  assert.deepEqual([env.CLICK_CREATIVE_MODE, env.CLICK_CREATIVE_DAILY_USD, env.AI_ALLOWED_ORIGINS],
    ["development", "2", "http://localhost:3000"])
  for (const name of ["VERCEL_ENV", "NODE_ENV", "CLICK_PHASE9", "AUTH_URL"]) assert.equal(name in env, false)
  assert.equal(JSON.stringify(env).includes("prod-secret"), false)
})

test("켜진 서버도 시험용이 아닌 DB로는 요청을 보내지 않아요", () => {
  const code = `
    let sent = 0
    globalThis.fetch = async () => { sent++; return new Response("ok") }
    await import(${JSON.stringify(new URL("./phase12LocalGuard.mjs", import.meta.url).href)})
    const go = (url) => fetch("https://db.invalid/sql", { headers: { "Neon-Connection-String": url } }).then(() => "ok", () => "blocked")
    const result = [await go(${JSON.stringify(PROD)}), await go(${JSON.stringify(TEST)})]
    await fetch("https://other.invalid")
    process.stdout.write("RESULT" + JSON.stringify([...result, sent]))`
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
    encoding: "utf8", env: { ...process.env, CLICK_PHASE12_DB_HOST: "ep-test-1.example.test" },
  })
  assert.match(run.stdout, /RESULT\["blocked","ok",2\]/)
  assert.doesNotMatch(run.stdout + run.stderr, /secret|example\.test/)
})
