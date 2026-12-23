// CLICK_CHECK_MODE=relaxed experiment. Offline only: every provider response is a mock.
import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import sharp from "sharp"
import { validatePlan } from "./livePlan.ts"
import { review } from "./design.ts"
import { createLive } from "./live.mjs"
import { loadSettings, falHelium } from "./transport.mjs"
import { saveAesthetic, aestheticFolder, repoRoot } from "./aesthetic.mjs"
import { readArgs, runOnce } from "./aestheticRun.mjs"
import { fixture, memo, mockConfig, sample, placeholder, googleAnswer } from "./fixture.mjs"

const asOf = "2026-12-22T00:00:00Z"
const sources = new Map([["memo", memo]])
const strict = (plan) => validatePlan(plan, sources, [], asOf)
const relaxed = (plan) => validatePlan(plan, sources, [], asOf, undefined, { relaxed: true })
const variant = (change) => {
  const plan = fixture()
  change(plan, (id) => plan.layers.find((b) => b.id === id))
  return plan
}
const rejects = (fn, reason) => assert.throws(fn, (e) => e.message === reason)

test("strict default: no warnings key and identical result to before", () => {
  const before = strict(fixture())
  assert.equal("warnings" in before, false)
  const after = relaxed(fixture())
  assert.deepEqual(after.warnings, [])
  assert.deepEqual(after.pages, before.pages)
})

test("taste/temperature/season claims: strict blocks, relaxed only warns", () => {
  const plan = variant((p, at) => {
    at("tag").text = "달콤하고 차가운 겨울 한 잔"
  })
  rejects(() => strict(plan), "fact")
  const { warnings } = relaxed(plan)
  assert.equal(warnings.length, 1)
  assert.equal(warnings[0].rule, "unsupported-claim")
  assert.deepEqual(warnings[0].words.sort(), ["season:겨울", "taste:달콤", "temperature:차가운"])
})

test("fact ledger entries without evidence only warn, except price facts", () => {
  const taste = variant((p) => {
    p.facts = [{ category: "taste", value: "새콤달콤", source: "memo", quote: "새콤달콤" }]
  })
  rejects(() => strict(taste), "fact")
  assert.equal(relaxed(taste).warnings[0].rule, "fact-ledger")
  const price = variant((p) => {
    p.facts = [{ category: "price", value: "7000원", source: "memo", quote: "7000원" }]
  })
  rejects(() => relaxed(price), "fact")
})

test("product name mismatch: strict blocks, relaxed warns", () => {
  const plan = variant((p, at) => {
    at("main").product = "생딸기라떼"
    at("price").product = "생딸기라떼"
  })
  rejects(() => strict(plan), "product")
  const rules = relaxed(plan).warnings.map((w) => w.rule)
  assert.ok(rules.includes("product-source"))
  assert.ok(rules.includes("product-title"))
  assert.ok(rules.includes("price-product-link"))
})

test("prices stay strict in relaxed mode", () => {
  const invented = variant((p, at) => {
    at("price").text = "7,000원"
  })
  rejects(() => relaxed(invented), "price")
  const changed = variant((p, at) => {
    Object.assign(at("price"), { text: "6,000원", quote: "6000원" })
  })
  rejects(() => relaxed(changed), "evidence")
  const inCopy = variant((p, at) => {
    at("tag").text = "단 5,000원"
  })
  rejects(() => relaxed(inCopy), "price")
  const missing = variant((p) => {
    p.layers = p.layers.filter((b) => b.role !== "price")
  })
  rejects(() => relaxed(missing), "price")
  const promotion = variant((p, at) => {
    at("tag").text = "베스트셀러 한 잔"
  })
  rejects(() => relaxed(promotion), "fact")
})

test("overflowing layout falls back to the rule engine layout", () => {
  const plan = variant((p, at) => {
    at("main").size = 100
  })
  rejects(() => strict(structuredClone(plan)), "layout")
  const result = relaxed(plan)
  const warning = result.warnings.find((w) => w.rule === "layout")
  assert.equal(warning.detail, "rules-engine-layout")
  assert.ok(warning.words.includes("넘침 예상"))
  assert.deepEqual(result.quality.errors, [])
  const main = plan.layers.find((b) => b.id === "main")
  const box = result.pages[0].find((b) => b.id === "main")
  assert.deepEqual([main.x, main.y, main.w, main.h, main.size], [box.x, box.y, box.w, box.h, box.size])
  assert.equal(box.text, "딸기라떼")
})

test("overlapping boxes also fall back; texts and photo are kept", () => {
  const plan = variant((p, at) => {
    at("tag").y = 560
  })
  rejects(() => strict(structuredClone(plan)), "geometry")
  const result = relaxed(plan)
  assert.deepEqual(result.warnings.at(-1).words, ["geometry"])
  assert.deepEqual(
    result.pages[0].map((b) => b.text).sort(),
    fixture().layers.map((b) => b.text).sort(),
  )
})

test("low contrast only: ink adjusted, AI layout kept", () => {
  const plan = variant((p) => {
    p.ink = "#fff0e0"
  })
  rejects(() => strict(structuredClone(plan)), "layout")
  const result = relaxed(plan)
  const warning = result.warnings.at(-1)
  assert.equal(warning.detail, "ink-adjusted")
  assert.equal(result.ink, "#111111")
  assert.deepEqual(result.pages[0], strict(fixture()).pages[0])
  assert.deepEqual(review({ blocks: [], photos: [], goals: [], memo: "" }, [[]], result.bg, result.ink).errors, [])
})

test("edits keep strict geometry even in relaxed mode", () => {
  const previous = fixture()
  const plan = variant((p, at) => {
    p.change = "layout"
    at("main").size = 100
  })
  rejects(
    () => validatePlan(plan, new Map([...sources, ["edit", "제목 키워줘"]]), [], asOf, previous, { relaxed: true }),
    "layout",
  )
})

test("CLICK_CHECK_MODE: only the exact value relaxed turns it on", () => {
  assert.equal(loadSettings({}).checkMode, "strict")
  assert.equal(loadSettings({ CLICK_CHECK_MODE: "strict" }).checkMode, "strict")
  assert.equal(loadSettings({ CLICK_CHECK_MODE: "RELAXED" }).checkMode, "strict")
  assert.equal(loadSettings({ CLICK_CHECK_MODE: "relaxed" }).checkMode, "relaxed")
})

const claimAnswer = (change) => async (url) => {
  if (url.startsWith("https://fal.run/")) return Response.json({ images: [{ url: placeholder }] })
  return googleAnswer(variant(change))
}
function setup(checkMode, send) {
  const saved = []
  const api = createLive(
    { ...mockConfig, ...(checkMode ? { checkMode } : {}) },
    {
      send,
      folder: () => "C:/fake/.tmp-aesthetic/run",
      saveAesthetic: async (record, usage) => {
        saved.push({ record, usage })
        return ["plan.json", "warnings.json", "usage.json", "poster.png"]
      },
    },
  )
  return { api, saved }
}
const sweet = (p, at) => {
  at("tag").text = "달콤한 한 잔"
}

test("strict live run: same blocking error, nothing saved, no extra fields", async () => {
  const { api, saved } = setup(undefined, claimAnswer(sweet))
  await assert.rejects(api.run(sample), (e) => {
    assert.equal(e.message, "Gemini 기획 검증 실패 · 근거 없는 상품 사실")
    assert.equal(e.warnings, undefined)
    return true
  })
  assert.equal(saved.length, 0)
  assert.equal("checkMode" in api.status(), false)
  const ok = setup("strict", claimAnswer(() => {}))
  const result = await ok.api.run(sample)
  for (const key of ["checkMode", "warnings", "aesthetic"]) assert.equal(key in result, false)
  assert.equal(ok.saved.length, 0)
})

test("relaxed live run: image is generated, warnings returned and saved", async () => {
  const { api, saved } = setup("relaxed", claimAnswer(sweet))
  assert.equal(api.status().checkMode, "relaxed")
  const result = await api.run(sample)
  assert.equal(result.usage.llmCalls, 1)
  assert.equal(result.usage.imageCalls, 1)
  assert.equal(result.checkMode, "relaxed")
  assert.deepEqual(result.warnings, [{ rule: "unsupported-claim", words: ["taste:달콤"] }])
  assert.equal("warnings" in result.design, false)
  assert.equal(result.aesthetic.saved, true)
  assert.equal(saved.length, 1)
  assert.equal(saved[0].record.status, "success")
  assert.equal(saved[0].record.image, placeholder)
  assert.equal(saved[0].usage.actualCostUSD, 0)
})

test("relaxed live run blocked by price: no image call, warnings and failure saved", async () => {
  const { api, saved } = setup("relaxed", claimAnswer((p, at) => {
    at("price").text = "7,000원"
  }))
  await assert.rejects(api.run(sample), (e) => {
    assert.equal(e.message, "Gemini 기획 검증 실패 · 가격 또는 상품 연결")
    assert.equal(e.usage.imageCalls, 0)
    assert.equal(e.aesthetic.saved, true)
    return true
  })
  assert.equal(saved[0].record.status, "failed")
  assert.equal(saved[0].record.error.rule, "price")
})

const pngUri = async (width, height, background) =>
  "data:image/png;base64," +
  (await sharp({ create: { width, height, channels: 4, background } }).png().toBuffer()).toString("base64")

test("saveAesthetic writes poster PNG, plan, warnings and usage", async () => {
  const root = mkdtempSync(join(tmpdir(), "click-aesthetic-"))
  try {
    const design = strict(fixture())
    for (const layered of [false, true]) {
      const folder = aestheticFolder(root)
      design.typography = layered ? { main: { align: "left", family: "serif", weight: 800, color: "#5b1924" } } : undefined
      const record = {
        action: "generate",
        folder,
        status: "success",
        plan: fixture(),
        design,
        layered,
        files: [],
        image: layered ? await pngUri(600, 800, "#20140f") : placeholder,
        warnings: [{ rule: "unsupported-claim", words: ["taste:달콤"] }],
      }
      const files = await saveAesthetic(record, { llmCalls: 1, imageCalls: 1, actualCostUSD: 0.1 })
      assert.deepEqual(files, ["plan.json", "warnings.json", "usage.json", "source.png", "poster.png"])
      const meta = await sharp(join(folder, "poster.png")).metadata()
      assert.deepEqual([meta.width, meta.height], [1500, 2100])
      const warnings = JSON.parse(readFileSync(join(folder, "warnings.json"), "utf8"))
      assert.equal(warnings.count, 1)
      assert.equal(JSON.parse(readFileSync(join(folder, "usage.json"), "utf8")).actualCostUSD, 0.1)
      assert.equal(JSON.parse(readFileSync(join(folder, "plan.json"), "utf8")).plan.layers.length, 5)
    }
    const failed = aestheticFolder(root)
    const files = await saveAesthetic(
      { action: "generate", folder: failed, status: "failed", warnings: [], error: { rule: "price" } },
      { llmCalls: 1, imageCalls: 0 },
    )
    assert.deepEqual(files, ["plan.json", "warnings.json", "usage.json"])
    assert.equal(existsSync(join(failed, "poster.png")), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("CLI guards: approval flag, memo, relaxed mode and 1+1 approval", async () => {
  assert.throws(() => readArgs(["node", "x", "--memo", "딸기라떼 6500원"]), /--approve-one/)
  assert.throws(() => readArgs(["node", "x", "--approve-one"]), /메모/)
  assert.equal(readArgs(["node", "x", "--approve-one", "--memo", "\uFEFF딸기라떼 6500원 "]).memo, "딸기라떼 6500원")
  const live = { mode: "live", fal: "offline", llmLimit: 1, imageLimit: 1, provider: "fal-openrouter", model: falHelium }
  const never = async () => assert.fail("no request expected")
  const quiet = { send: never, print: () => {} }
  await assert.rejects(runOnce({ ...live, checkMode: "strict" }, "메모", quiet), /CLICK_CHECK_MODE=relaxed/)
  await assert.rejects(runOnce({ ...live, checkMode: "relaxed", mode: "rules" }, "메모", quiet), /CLICK_AI_MODE=live/)
  await assert.rejects(runOnce({ ...live, checkMode: "relaxed", imageLimit: 0 }, "메모", quiet), /CLICK_APPROVED_IMAGE_CALLS=1/)
})

test("CLI over the fal route: capped at 1 Helium + 1 image even if more is approved", async () => {
  const calls = []
  const canvas = await pngUri(300, 400, "#fff7ee")
  const send = async (url, options) => {
    calls.push(url)
    if (url.endsWith("/chat/completions")) {
      const plan = variant(sweet)
      plan.typography = plan.layers
        .filter((b) => b.role !== "photo")
        .map((b) => ({ id: b.id, align: "center", family: "sans-serif", weight: 800, color: plan.ink }))
      return Response.json({
        choices: [{ message: { role: "assistant", content: JSON.stringify(plan) } }],
        usage: { prompt_tokens: 10, completion_tokens: 10, cost: 0.02 },
      })
    }
    return Response.json({ images: [{ url: canvas }], usage: { cost: 0.1 } })
  }
  const lines = []
  const settings = { ...loadSettings({ CLICK_CHECK_MODE: "relaxed", CLICK_AI_MODE: "live", CLICK_APPROVED_LLM_CALLS: "5", CLICK_APPROVED_IMAGE_CALLS: "5" }), fal: "offline" }
  const outcome = await runOnce(settings, memo, { send, print: (l) => lines.push(l) })
  try {
    assert.equal(outcome.error, undefined)
    assert.equal(calls.length, 2)
    assert.equal(outcome.usage.remaining.llm, 0)
    assert.equal(outcome.usage.remaining.images, 0)
    assert.ok(lines.some((l) => l.startsWith("예상 비용")))
    assert.ok(lines.some((l) => l.includes("경고 · unsupported-claim")))
    const poster = lines.find((l) => l.startsWith("포스터 PNG · "))
    assert.ok(poster && existsSync(poster.slice("포스터 PNG · ".length)))
  } finally {
    if (outcome.aesthetic?.folder?.startsWith(".tmp-aesthetic"))
      rmSync(join(repoRoot, outcome.aesthetic.folder), { recursive: true, force: true })
  }
})
