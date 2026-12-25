// 15C-1 원본을 읽기만 하는 무과금 재검증. 전송 객체와 인증 설정은 사용하지 않는다.
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { request15C, review15C, trials } from "./phase15C.mjs"

const root = fileURLToPath(
  new URL("../../../.tmp-phase15/15C/", import.meta.url),
)
const out = mkdtempSync(join(root, "recheck-"))
const report = { llmCalls: 0, imageCalls: 0, costUSD: 0, results: [] }
for (const id of ["latte", "tteokbokki"]) {
  const read = (name) =>
    JSON.parse(readFileSync(join(root, id, name + ".json"), "utf8"))
  const folder = join(out, id)
  mkdirSync(folder)
  const save = (name, v) =>
    writeFileSync(join(folder, name + ".json"), JSON.stringify(v, null, 2), {
      flag: "wx",
    })
  try {
    const raw = JSON.parse(read("helium").text)
    const lock = JSON.parse(request15C(trials[id]).input)
    assert.deepEqual({ raw, lock }, read("before"))
    const initial = read("review")
    save("initial-review", initial)
    const { direction, payload } = review15C(lock, raw, save)
    assert.ok(direction.includes(raw.idea))
    assert.ok(payload.prompt.startsWith(direction + "\n"))
    assert.ok(payload.prompt.endsWith(lock.lines.join("\n")))
    assert.doesNotMatch(direction, /\b(?:iced|frosty|free)\b/i)
    report.results.push({
      id,
      initial: initial.issues,
      idea: raw.idea,
      winner: raw.winner,
      status: "검증 통과 · 미전송",
    })
  } catch (error) {
    report.results.push({
      id,
      status: "중단",
      reason: error.code ?? error.message,
    })
    process.exitCode = 1
  }
}
writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2), {
  flag: "wx",
})
console.log(out, report)
