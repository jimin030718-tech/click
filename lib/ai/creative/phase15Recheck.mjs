import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { plan15, lock15 } from "./phase15.mjs"

const root = fileURLToPath(
  new URL("../../../.tmp-phase15/latte/", import.meta.url),
)
const read = (name) =>
  JSON.parse(readFileSync(join(root, name + ".json"), "utf8"))
const { text } = read("helium")
const raw = JSON.parse(text)
assert.deepEqual(raw, read("before"))
const memo = "생딸기라떼 6500원"
assert.deepEqual(JSON.parse(read("planning-request").input), lock15(memo))
const base = join(root, "15B-1")
mkdirSync(base, { recursive: true })
const dir = mkdtempSync(join(base, "check-"))
function save(name, value) {
  writeFileSync(join(dir, name + ".json"), JSON.stringify(value, null, 2), {
    flag: "wx",
  })
}
save("initial-review", read("review"))
save("initial-failure", read("failure"))
// 기록된 구조화 응답만 재생한다. 인증 설정과 전송 객체를 만들지 않는다.
const replay = async (_system, _input, _schema, _usage, onRaw) => {
  onRaw(text)
  return raw
}
try {
  const { after, payload } = await plan15(memo, {}, replay, (name, value) =>
    save(name === "prompt" ? "candidate" : name, value),
  )
  const preserved = {
    idea: after.idea === raw.idea,
    identity: after.identity === raw.identity.replace("crushed ", ""),
    shot: after.shot === raw.shot,
    lettering:
      /heavy rounded bases.*upper stems sweeping upward.*counters wide and open/.test(
        after.lettering,
      ),
    graphics:
      /undulating horizontal bands.*deep berry red below.*off-white above.*marbled/.test(
        after.graphics,
      ),
    space: after.space === raw.space,
    price: after.price === raw.price,
  }
  save("preserved", preserved)
  assert.ok(Object.values(preserved).every(Boolean))
  const d3 = JSON.parse(
    readFileSync(
      join(root, "../../.tmp-phase14/benchmark/D3/prompt.json"),
      "utf8",
    ),
  )
  assert.deepEqual(payload, { ...d3, prompt: payload.prompt })
  for (const line of lock15(memo).lines)
    assert.equal(payload.prompt.split(line).length, 2)
  assert.doesNotMatch(payload.prompt, /\b(?:cream|organic|pulp|crushed)\b/i)
  save("prompt", payload)
  save("status", {
    result: "자동 검증 통과 · 미전송",
    source: "../../helium.json",
    llmCalls: 0,
    imageCalls: 0,
    costUSD: 0,
  })
  console.log(dir)
} catch (e) {
  save("failure", { reason: e.message })
  throw e
}
