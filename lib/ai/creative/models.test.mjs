import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync, mkdtempSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { createTransport, geminiProfile, loadSettings } from "./transport.mjs"
import { runLab } from "./posterLab.mjs"
import { googleAnswer } from "./fixture.mjs"
import { createLayeredFixture } from "./layeredFixture.mjs"
import { reviewSheets } from "./visualReview.mjs"
import sharp from "sharp"
for (const [model, level] of [
  ["gemini-helium", "minimal"],
  ["gemini-3.1-flash-lite", "minimal"],
  ["gemini-3.8-flash", "low"],
]) {
  test(model + " structured planning", async () => {
    const config = { provider: "google-direct-legacy", google: "offline", model }
    const usage = { llmCalls: 0 }
    let body
    const io = createTransport(config, async (url, opt) => {
      assert.ok(url.endsWith("/interactions"))
      body = JSON.parse(opt.body)
      return googleAnswer({ ok: true })
    })
    assert.deepEqual(
      await io.plan("system", "text", { type: "object" }, usage),
      { ok: true },
    )
    assert.equal(body.model, model)
    assert.equal(body.generation_config.thinking_level, level)
    assert.equal(body.response_format.mime_type, "application/json")
    const price = geminiProfile(model)
    assert.equal(
      usage.llmEstimateUSD,
      (1200 * price.input + 642 * price.output) / 1e6,
    )
    assert.equal(usage.llmCalls, 1)
  })
}
test("model policy and date boundary", () => {
  assert.equal(loadSettings({}).provider, "fal-openrouter")
  assert.equal(loadSettings({}).model, "google/gemini-helium")
  assert.equal(
    loadSettings({ CLICK_GEMINI_MODEL: "gemini-helium" }).model,
    "google/gemini-helium",
  )
  assert.throws(() => loadSettings({ CLICK_LLM_PROVIDER: "google-direct" }))
  assert.throws(() =>
    loadSettings({ CLICK_GEMINI_MODEL: "gemini-3.1-flash-lite" }),
  )
  assert.throws(() => geminiProfile("gemini-3.5-flash"))
  assert.throws(() => geminiProfile("unknown"))
  assert.equal(
    geminiProfile("gemini-3.8-flash", Date.UTC(2026, 11, 31)).output,
    3.75,
  )
  assert.equal(
    geminiProfile("gemini-3.8-flash", Date.UTC(2027, 0, 1)).output,
    7.5,
  )
})
test("lab single image only, text stays editable", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "click-lab-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const offline = await createLayeredFixture()
  const urls = []
  const send = async (url, opt) => {
    urls.push(url)
    assert.equal(JSON.parse(opt.body).resolution, "2K")
    return offline(url, opt)
  }
  const config = { mode: "live", fal: "offline", imageLimit: 1 }
  await assert.rejects(runLab({ ...config, imageLimit: 0 }, root, send))
  const dir = await runLab(config, root, send)
  assert.deepEqual(urls, ["https://fal.run/google/nano-banana-3"])
  const { width, height } = await sharp(join(dir, "poster.png")).metadata()
  assert.deepEqual([width, height], [1500, 2100])
  assert.match(readFileSync(join(dir, "poster.svg"), "utf8"), /딸기라떼/)
  const usage = JSON.parse(readFileSync(join(dir, "usage.json"), "utf8"))
  assert.deepEqual(
    [usage.llmCalls, usage.imageCalls, usage.layerCalls, usage.costUSD],
    [0, 1, 0, 0],
  )
})
test("review sheets merge independent cases without inventing scores", () => {
  const a = {
    cases: [
      { id: "a", input: { memo: "sample" }, expected: { goal: "launch" } },
    ],
  }
  assert.equal(reviewSheets([a])[0].checks.length, 6)
  assert.throws(() => reviewSheets([a, a]))
})
