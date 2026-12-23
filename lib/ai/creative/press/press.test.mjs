import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { createHash } from "node:crypto"
import hashes from "./hashes.json" with { type: "json" }
import { font, shape } from "./type.mjs"
import { openFonts } from "./fonts.mjs"
import { study } from "./studies.mjs"
import { principles, axes, toScene } from "./handoff.mjs"
import { position, overlaps } from "./compose.mjs"
import { copy, studies } from "./brief.mjs"
import { experiment } from "./run.mjs"
import { createLayeredFixture } from "../layeredFixture.mjs"

const pressPlan = () => {
  const layer = (font, x, y, size, align = "center") => ({
    font,
    x,
    y,
    size,
    tracking: 0,
    leading: 120,
    split: 0,
    align,
    angle: 0,
    vertical: false,
    radius: 0,
    color: "#5b1924",
    outline: "",
    stroke: 0,
    shadow: 0,
    runs: [],
  })
  return {
    facts: {
      product: copy.title,
      price: copy.price,
      launch: copy.badge,
    },
    concept: "A bold editorial composition with an open product area.",
    relation: "Keep the title above the product and price below it.",
    viewingDistance: "Prioritize a readable product title and price.",
    graphic: "Use restrained rules and generous negative space.",
    shot: "A generic unbranded serving form with directional studio light.",
    title: layer("display", 300, 75, 70),
    price: layer("bold", 300, 760, 36),
    badge: layer("latin", 300, 30, 16),
    note: layer("sans", 300, 610, 22),
  }
}

const falPlanAnswer = (plan) =>
  Response.json({
    choices: [{ message: { content: JSON.stringify(plan) } }],
    usage: {
      prompt_tokens: 10,
      completion_tokens: 10,
      total_tokens: 20,
      cost: 0,
    },
  })
test("pinned OFL fonts and required glyphs", () => {
  for (const [name, hash] of Object.entries(hashes))
    assert.equal(
      createHash("sha256")
        .update(
          readFileSync(
            new URL("./node_modules/press-fonts/" + name, import.meta.url),
          ),
        )
        .digest("hex"),
      hash,
    )
  for (const id in openFonts)
    for (const c of id === "latin"
      ? "Strawberry Latte"
      : Object.values(copy).join(""))
      assert.ok(font(id).charToGlyphIndex(c))
  assert.throws(() => font("unknown"))
})
for (const name in studies)
  test("protected glass and trim " + name, () => {
    const {
      layers,
      frame: [x, y, w],
      paper,
    } = study(name)
    const product = [154, 210, 446, 688].map(
      (v, i) => (v * w) / 600 + (i % 2 ? y : x),
    )
    const placed = position(layers, [product])
    assert.ok(
      placed.every(
        (p) => !overlaps(p.box, product) && p.box[0] >= 20 && p.box[3] <= 820,
      ),
    )
    const scene = toScene(placed, paper)
    assert.ok(
      scene.layers.every((l) => l.x >= 0 && l.y >= 0 && l.w <= 1 && l.h <= 1),
    )
    assert.equal(scene.layers.find((l) => l.id === "price").text, "6,500원")
  })
test("unsafe copy and missing glyphs blocked", () => {
  const layer = study("premium").layers.find((l) => l.id === "price")
  assert.throws(() => shape({ ...layer, angle: 5 }))
  assert.throws(() => position([{ ...layer, text: "5,500원" }], []))
  assert.throws(() => shape({ ...layer, font: "latin" }))
  assert.throws(() => position([layer], [[0, 0, 600, 840]]))
})
test("curve, mixed faces, transforms and editable ink", () => {
  const b = shape({
    text: "딸기",
    font: "sans",
    size: 31,
    x: 20,
    y: 30,
    color: "#882244",
    radius: 60,
    outline: "#ffffff",
    stroke: 1,
    runs: [{ from: 0, to: 1, font: "display", angle: 4, sx: 0.9, sy: 1.1 }],
  })
  assert.deepEqual(b.faces, ["display", "sans"])
  assert.match(b.render(true), /<text/)
  assert.match(b.render(false), /<path/)
})
test("design team and unreviewed references excluded", () => {
  const r = {
    origin: "external",
    approved: true,
    reviewer: "QA",
    id: 2,
    analysis: Object.fromEntries(axes.map((k) => [k, "review"])),
  }
  assert.equal(
    principles([r, { ...r, origin: "internal" }, { ...r, approved: false }])
      .length,
    1,
  )
})
test("B gets a single 2K image, no duplicate or planning", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "press-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const offline = await createLayeredFixture()
  const calls = []
  const run = () =>
    experiment(
      "B",
      "editorial",
      {
        provider: "fal-openrouter",
        model: "google/gemini-helium",
        fal: "mock",
        imageLimit: 1,
      },
      root,
      async (url, opt) => {
        calls.push(url)
        const body = JSON.parse(opt.body)
        assert.equal(body.resolution, "2K")
        assert.match(body.prompt, /6,500원/)
        return offline(url, opt)
      },
    )
  await run()
  await assert.rejects(run())
  assert.deepEqual(calls, ["https://fal.run/google/nano-banana-3"])
})
test("B accepts a bounded synthetic campaign without adding default latte copy", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "press-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const offline = await createLayeredFixture()
  const campaign = {
    businessType: "restaurant",
    product: "김치찌개",
    price: "9,000원",
    purpose: "synthetic menu promotion",
    displayCopy: ["김치찌개", "9,000원"],
    confirmedDetails: ["두부"],
    synthetic: true,
    direction: "Overhead bowl crop, charcoal and warm red palette, open price area. No cream backdrop.",
  }
  let prompt
  const folder = await experiment(
    "B",
    "scale",
    {
      provider: "fal-openrouter",
      model: "google/gemini-helium",
      fal: "mock",
      imageLimit: 1,
    },
    root,
    async (url, options) => {
      const body = JSON.parse(options.body)
      prompt = body.prompt
      return offline(url, options)
    },
    campaign,
  )
  const saved = JSON.parse(readFileSync(join(folder, "plan.json"), "utf8"))

  assert.equal(saved.campaign.product, "김치찌개")
  assert.equal(saved.campaign.price, "9,000원")
  assert.equal(saved.copy.title, "김치찌개")
  assert.equal(saved.copy.price, "9,000원")
  assert.equal(saved.plan.direction, campaign.direction)
  assert.equal(saved.prompt, prompt)
  assert.match(prompt, /김치찌개/)
  assert.match(prompt, /9,000원/)
  assert.match(prompt, /Confirmed visual product details: 두부/)
  assert.match(prompt, /synthetic concept test/)
  assert.match(prompt, /No cream backdrop/)
  assert.doesNotMatch(prompt, /딸기라떼|오늘의 한 잔/)
})
test("C rejects malformed plan before image", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "press-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const calls = []
  await assert.rejects(
    experiment(
      "C",
      "premium",
      {
        provider: "fal-openrouter",
        model: "google/gemini-helium",
        fal: "mock",
        imageLimit: 1,
        llmLimit: 1,
      },
      root,
      async (url) => {
        calls.push(url)
        return Response.json({
          status: "completed",
          steps: [
            { type: "model_output", content: [{ type: "text", text: "{}" }] },
          ],
        })
      },
    ),
  )
  assert.equal(calls.length, 1)
  assert.ok(calls[0].endsWith("/openrouter/router/openai/v1/chat/completions"))
})

test("C blocks unsupported product claims before any image request", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "press-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const calls = []
  const plan = pressPlan()
  plan.shot = "A winter drink with fresh strawberry compote and sweet milk foam."
  await assert.rejects(
    experiment(
      "C",
      "premium",
      {
        provider: "fal-openrouter",
        model: "google/gemini-helium",
        fal: "mock",
        imageLimit: 1,
        llmLimit: 1,
      },
      root,
      async (url) => {
        calls.push(url)
        return falPlanAnswer(plan)
      },
    ),
    /사실 근거가 없는 연출 지시/,
  )
  assert.equal(calls.length, 1)
  assert.match(calls[0], /chat\/completions$/)
  const usage = JSON.parse(
    readFileSync(join(root, "C-premium", "usage.json"), "utf8"),
  )
  assert.equal(usage.imageCalls, 0)
  assert.equal(usage.falCallCount, 1)
  assert.equal(usage.status, "failed")
})

test("C blocks missing font glyphs before any image request", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "press-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const calls = []
  const plan = pressPlan()
  plan.title.font = "latin"
  await assert.rejects(
    experiment(
      "C",
      "premium",
      {
        provider: "fal-openrouter",
        model: "google/gemini-helium",
        fal: "mock",
        imageLimit: 1,
        llmLimit: 1,
      },
      root,
      async (url) => {
        calls.push(url)
        return falPlanAnswer(plan)
      },
    ),
    /글리프 배치 사전 검증 실패/,
  )
  assert.equal(calls.length, 1)
  assert.match(calls[0], /chat\/completions$/)
  const usage = JSON.parse(
    readFileSync(join(root, "C-premium", "usage.json"), "utf8"),
  )
  assert.equal(usage.imageCalls, 0)
  assert.equal(usage.falCallCount, 1)
})

test("C preflights glyph bounds, then records only provider-reported fal costs", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "press-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const { default: sharp } = await import("sharp")
  const offline = await createLayeredFixture()
  const calls = []
  const plan = pressPlan()
  const folder = await experiment(
    "C",
    "premium",
    {
      provider: "fal-openrouter",
      model: "google/gemini-helium",
      fal: "mock",
      imageLimit: 1,
      llmLimit: 1,
    },
    root,
    async (url, options) => {
      calls.push(url)
      if (url.endsWith("/openrouter/router/openai/v1/chat/completions"))
        return falPlanAnswer(plan)
      return offline(url, options)
    },
  )
  const preflight = JSON.parse(readFileSync(join(folder, "preflight.json")))
  const usage = JSON.parse(readFileSync(join(folder, "usage.json"), "utf8"))
  const savedPlan = JSON.parse(readFileSync(join(folder, "plan.json"), "utf8"))
  const art = await sharp(readFileSync(join(folder, "art.png"))).metadata()
  assert.equal(preflight.status, "passed")
  assert.ok(preflight.placed.every((layer) => Array.isArray(layer.box)))
  assert.equal(usage.llmCalls, 1)
  assert.equal(usage.imageCalls, 1)
  assert.equal(usage.layerCalls, 0)
  assert.equal(usage.falCallCount, 2)
  assert.equal(usage.actualFalUSD, 0)
  assert.equal(usage.falCostStatus, "provider-reported")
  assert.equal(art.width, 1500)
  assert.equal(art.height, 2100)
  assert.equal(calls.length, 2)
  assert.ok(calls[0].includes("/openrouter/router/openai/v1/chat/completions"))
  assert.ok(calls[1].endsWith("/google/nano-banana-3"))
  assert.doesNotMatch(savedPlan.prompt, /fresh strawberry|compote|milk foam/i)
})
