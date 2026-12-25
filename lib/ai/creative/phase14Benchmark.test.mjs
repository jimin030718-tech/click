import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promptFor, settings, spent } from "./phase14Benchmark.mjs"
import { createTransport } from "./transport.mjs"

test("실험별 문구 고정과 기획 길이 검사, D4 차단", () => {
  const brief = "shape ".repeat(90).trim()
  for (const key of ["D1", "D2", "D3"]) {
    const p = promptFor(key, brief)
    assert.match(p, /생딸기라떼/)
    assert.match(p, /6500원/)
    assert.equal(p.includes(brief), key === "D2")
    assert.doesNotMatch(p, /PRICE INK|Visual instructions|REF-/)
  }
  assert.throws(() => promptFor("D4", brief))
  assert.throws(() => promptFor("D2", "short"))
})
test("비용 누락은 0원으로 처리하지 않는다", () => {
  const dir = mkdtempSync(join(tmpdir(), "click14d-"))
  mkdirSync(join(dir, "D1"))
  const path = join(dir, "D1", "usage.json")
  writeFileSync(path, '{"falCostUSD":null}')
  assert.throws(() => spent(dir))
  writeFileSync(path, '{"falCostUSD":0.15}')
  assert.equal(spent(dir), 0.15)
})
test("운영 요청은 seed 미지정, 실험만 고정하고 실패해도 재호출하지 않는다", async () => {
  const bodies = []
  const io = createTransport({ fal: "mock" }, async (_, opts) => {
    bodies.push(JSON.parse(opts.body))
    return Response.json({ error: "mock" }, { status: 400 })
  })
  for (const options of [{ fullCanvas: true }, settings]) {
    await assert.rejects(io.image("test", null, { imageCalls: 0 }, options))
  }
  assert.equal(bodies.length, 2)
  assert.deepEqual(bodies[1], { ...bodies[0], seed: settings.seed })
  assert.equal(bodies[1].num_images, 1)
  assert.equal(bodies[1].image_urls, undefined)
})
