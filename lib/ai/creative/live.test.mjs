import test from "node:test"
import assert from "node:assert/strict"
import { createLive } from "./live.mjs"
import { readFileSync } from "node:fs"
import { createTransport, checkMask } from "./transport.mjs"
import {
  fixture,
  mockConfig,
  sample,
  offline,
  placeholder,
  googleAnswer,
} from "./fixture.mjs"
import { validatePlan, schema } from "./livePlan.ts"

function setup(settings = {}, send = offline) {
  const logs = [],
    calls = []
  const api = createLive({ ...mockConfig, ...settings }, {
    send: (url, opt) => {
      calls.push([url, JSON.parse(opt.body)])
      return send(url, opt)
    },
    log: (r) => logs.push(r),
  })
  return { api, logs, calls }
}
const validate = (plan, memo = sample.memo) =>
  validatePlan(plan, new Map([["memo", memo]]), [], "2026-12-22T00:00:00Z")
const edit = (draft, value) => ({
  draft,
  edit: value,
  action: "edit",
  rights: true,
  consent: true,
})
test("TEST 01 Helium request and fal generation wire contracts", async () => {
  const { api, calls, logs } = setup()
  const result = await api.run(sample)
  assert.equal(result.mode, "mock")
  assert.equal(calls.length, 2)
  const [[endpoint, gemini], [fal, body]] = calls
  assert.equal(
    endpoint,
    "https://generativelanguage.googleapis.com/v1beta/interactions",
  )
  assert.equal(gemini.model, "gemini-helium")
  assert.deepEqual(gemini.response_format.schema, schema)
  assert.equal(fal, "https://fal.run/google/nano-banana-3")
  assert.equal(body.resolution, "1K")
  assert.equal(body.num_images, 1)
  assert.ok(result.design.pages[0].some((b) => b.text === "6,500원"))
  assert.equal(result.image, placeholder)
  assert.equal(logs[0].input, 1200)
  assert.equal(logs[0].estimatedUSD, 0)
  assert.ok(!JSON.stringify(logs).includes(sample.memo))
})
test("TEST 05 text revision never spends another image call", async () => {
  const { api, calls } = setup({ imageLimit: 1 })
  const first = await api.run(sample)
  const second = await api.run(edit(first.draft, "가격만 8500원으로 변경"))
  assert.equal(first.image, second.image)
  assert.equal(second.usage.imageCalls, 0)
  assert.equal(calls.length, 3)
  assert.ok(second.design.pages.flat().some((b) => b.text === "8,500원"))
  assert.ok(first.design.pages.flat().some((b) => b.text === "6,500원"))
})
test("TEST 04 synthetic PNG goes to edit, no reference leakage", async () => {
  const { api, calls } = setup()
  const r = await api.run({
    ...sample,
    files: [
      { id: "photo1", role: "food", data: placeholder },
      { id: "photo2", role: "reference", data: placeholder },
    ],
  })
  assert.equal(r.origin, "edited")
  assert.equal(calls[0][1].input[1].type, "image")
  assert.match(calls[1][0], /banana-3\/edit$/)
  assert.deepEqual(calls[1][1].image_urls, [placeholder])
})
test("TEST 02 missing secondary prices fail", () => {
  assert.throws(
    () =>
      validate(
        fixture(),
        "겨울 시즌 음료 딸기라떼 6500원, 뱅쇼 7000원, 핫초코 5500원. 생딸기",
      ),
    /price/,
  )
})
test("fact ledger requires exact source evidence and creative copy cannot add claims", () => {
  const plan = fixture()
  plan.facts = [
    {
      category: "ingredient",
      value: "생딸기",
      source: "memo",
      quote: "생딸기를 사용해",
    },
  ]
  assert.ok(validate(plan))

  plan.facts[0].quote = "딸기를 사용해"
  assert.throws(() => validate(plan), /fact/)

  const unsupported = fixture()
  unsupported.imagePrompt =
    "A winter seasonal latte with sweet milk foam and ice."
  assert.throws(() => validate(unsupported), /fact/)

  const negated = fixture()
  negated.facts = [
    {
      category: "ingredient",
      value: "우유",
      source: "memo",
      quote: "우유를 사용하지 않아",
    },
  ]
  assert.throws(() => validate(negated, "우유를 사용하지 않아"), /fact/)
})
test("TEST 03 conditional discount arithmetic and required conditions", () => {
  const memo =
    "후라이드 치킨 원래 19000원인데 월요일부터 목요일까지 오후 5시부터 8시까지 3000원 할인. 배달 제외, 포장과 매장 식사만"
  const plan = fixture()
  const [label, title, art, tag, price] = plan.layers
  Object.assign(title, {
    text: "후라이드 치킨",
    product: "후라이드 치킨",
    quote: "후라이드 치킨",
  })
  Object.assign(label, {
    role: "price",
    text: "19,000원",
    product: title.product,
    quote: "19000원",
  })
  Object.assign(price, {
    text: "16,000원",
    product: title.product,
    quote: memo,
  })
  Object.assign(tag, {
    role: "condition",
    text: "월요일~목요일 오후 5시~8시 배달 제외 포장·매장 식사",
    size: 19,
    quote: memo,
  })
  assert.ok(validate(plan, memo))
  price.text = "15,000원"
  assert.throws(() => validate(plan, memo), /price/)
  price.text = "16,000원"
  tag.text = "매장 식사"
  assert.throws(() => validate(plan, memo), /condition/)
})
test("unapproved mode, missing credentials and exhausted budgets fail closed", async () => {
  for (const config of [
    { mode: "rules" },
    { google: "" },
    { fal: "" },
    { llmLimit: 0 },
    { imageLimit: 0 },
  ]) {
    const { api, calls } = setup(config)
    await assert.rejects(api.run(sample))
    assert.equal(calls.length, 0)
  }
})
test("reject replay even when prior response failed", async () => {
  const { api, calls } = setup({}, async () =>
    Response.json({ secret: "hidden" }, { status: 429 }),
  )
  await assert.rejects(api.run(sample), /429/)
  await assert.rejects(api.run(sample), /이미/)
  assert.equal(calls.length, 1)
})
test("reject duplicate in flight", async () => {
  const { api } = setup()
  const first = api.run(sample)
  await assert.rejects(api.run(sample), /다른/)
  await first
})
test("timeout is redacted, no fallback and no retries", async () => {
  const { api, calls } = setup({}, async () => {
    throw new DOMException("secret", "TimeoutError")
  })
  await assert.rejects(
    api.run(sample),
    (e) => /시간 초과/.test(e.message) && !e.message.includes("secret"),
  )
  assert.equal(calls.length, 1)
})
test("wrong price or schema prevents image call", async () => {
  for (const value of [
    {},
    Object.assign(fixture(), { url: "untrusted" }),
    fixture(),
  ]) {
    if (value.layers) value.layers.at(-1).text = "7,000원"
    const { api, calls } = setup({}, async () => googleAnswer(value))
    await assert.rejects(api.run(sample))
    assert.equal(calls.length, 1)
  }
})
test("overlap, date, private notes and invented claims rejected", () => {
  for (const patch of [
    { y: 39 },
    { text: "2026-02-31" },
    { text: "직원용 메모" },
    { text: "국내산" },
  ]) {
    const p = fixture()
    Object.assign(p.layers[3], patch)
    assert.throws(() => validate(p))
  }
})
test("SVG and remote URL not accepted as uploaded PNG", async () => {
  const { api, calls } = setup()
  for (const data of [
    "data:image/svg+xml;base64,QQ==",
    "https://invalid",
    "data:image/png;base64,YQ==",
  ]) {
    await assert.rejects(
      api.run({ ...sample, files: [{ id: "photo1", role: "food", data }] }),
    )
  }
  assert.equal(calls.length, 0)
})
test("permission and draft ownership checks precede processing", async () => {
  const { api, calls } = setup()
  for (const req of [
    { ...sample, consent: false },
    { ...sample, rights: false },
    edit("invalid", "change"),
  ])
    await assert.rejects(api.run(req))
  assert.equal(calls.length, 0)
})
test("visual review receives the rendered canvas and no fal call", async () => {
  const { api, calls } = setup()
  const { draft } = await api.run(sample)
  const r = await api.run({
    action: "review",
    draft,
    consent: true,
    rights: true,
    rendered:
      "data:image/png;base64," +
      readFileSync(
        new URL("./comparison/launch-poster.png", import.meta.url),
      ).toString("base64"),
  })
  assert.equal(r.report.balance, "모의 검수")
  assert.equal(r.usage.imageCalls, 0)
  assert.equal(calls[2][1].input.at(-1).type, "image")
})
test("B is an explicit standalone comparison", async () => {
  const { api, calls } = setup()
  const { draft } = await api.run(sample)
  const r = await api.run({
    action: "compare",
    draft,
    consent: true,
    rights: true,
  })
  assert.equal(r.comparison, placeholder)
  assert.equal(r.usage.llmCalls, 0)
  assert.match(calls.at(-1)[1].prompt, /6,500원/)
})
test("unauthorized image changes cannot spend fal quota", async () => {
  const { api, calls } = setup({}, async (u, o) => {
    if (JSON.parse(o.body).input?.[0]?.text.includes("사진 보정"))
      return googleAnswer({ ...fixture(), change: "image" })
    return offline(u, o)
  })
  const { draft } = await api.run(sample)
  await assert.rejects(api.run(edit(draft, "사진 보정")), /동의/)
  assert.equal(calls.length, 3)
})
test("TEST 02 seasonal promotion preserves all prices and hierarchy", () => {
  const memo =
    "겨울 시즌 음료 홍보 포스터 만들어줘. 딸기라떼 6500원, 뱅쇼 7000원, 핫초코 5500원이야. 딸기라떼가 메인이고 나머지 두 메뉴는 작게 보여주면 좋겠어. 전체 메뉴판은 아니야."
  const p = fixture()
  p.goal = "시즌 홍보"
  p.layers[0].text = "WINTER"
  Object.assign(p.layers[2], { x: 170, w: 260, h: 260 })
  p.layers.splice(3, 1)
  p.layers.at(-1).y = 460
  for (const [i, product, num] of [
    [0, "뱅쇼", 7000],
    [1, "핫초코", 5500],
  ]) {
    const y = 580 + i * 100
    const item = {
      ...p.layers[1],
      id: "item" + i,
      product,
      quote: product,
      text: product,
      role: "item",
      w: 220,
      h: 70,
      size: 26,
      y,
    }
    const price = {
      ...p.layers[3],
      id: "amount" + i,
      product,
      quote: num + "원",
      text: num.toLocaleString("ko-KR") + "원",
      x: 300,
      w: 240,
      h: 70,
      size: 26,
      y,
    }
    p.layers.push(item, price)
  }
  const result = validate(p, memo)
  assert.equal(result.pages[0].filter((b) => b.role === "price").length, 3)
  p.layers.at(-1).text = "7,000원"
  assert.throws(() => validate(p, memo), /price/)
})
test("provider response cannot cause arbitrary fetch or SVG rendering", async () => {
  const { api, calls } = setup({}, async (url, opt) =>
    url.startsWith("https://fal.run/")
      ? Response.json({ images: [{ url: "http://127.0.0.1/test.svg" }] })
      : offline(url, opt),
  )
  await assert.rejects(api.run(sample), /다운로드 차단/)
  assert.equal(calls.length, 2)
})
test("Google structured output timeout/corruption is not retried", async () => {
  const { api, calls } = setup({}, async () =>
    Response.json({
      status: "completed",
      steps: [{ type: "model_output", content: [{ type: "text", text: "{" }] }],
    }),
  )
  await assert.rejects(api.run(sample), /JSON/)
  assert.equal(calls.length, 1)
})
test("read-only review checks canvas dimensions before spending", async () => {
  const { api, calls } = setup()
  const { draft } = await api.run(sample)
  await assert.rejects(
    api.run({
      action: "review",
      draft,
      consent: true,
      rights: true,
      rendered: placeholder,
    }),
    /해상도/,
  )
  assert.equal(calls.length, 2)
})
test("PDF sent inline as document without forwarding to fal", async () => {
  const { api, calls } = setup()
  const data =
    "data:application/pdf;base64," +
    Buffer.from("%PDF-1.4\n%%EOF").toString("base64")
  await api.run({ ...sample, files: [{ id: "photo1", role: "pdf", data }] })
  assert.equal(calls[0][1].input[1].type, "document")
  assert.ok(!JSON.stringify(calls[1]).includes("application/pdf"))
})
test("mask edit and transparent options use existing image model", async () => {
  let body
  const io = createTransport(mockConfig, async (url, opt) => {
    body = JSON.parse(opt.body)
    return Response.json({
      images: [{ url: placeholder }],
      usage: { cost: 0.04 },
    })
  })
  const usage = { imageCalls: 0 }
  await io.image("test", placeholder, usage, { transparent: true })
  assert.equal(body.background, "transparent")
  assert.equal(usage.falCostUSD, 0.04)
  await assert.rejects(
    io.image("test", placeholder, usage, {
      mask: "data:image/svg+xml;base64,YQ==",
    }),
  )
  assert.equal(usage.imageCalls, 1)
})
test("price edit cannot change campaign text", async () => {
  const { api, calls } = setup({}, async (url, opt) => {
    if (JSON.parse(opt.body).input?.[0]?.text.includes("가격만")) {
      const p = fixture()
      p.change = "text"
      p.layers[3].text = "유기농"
      Object.assign(p.layers.at(-1), {
        source: "edit",
        quote: "8500원",
        text: "8,500원",
      })
      return googleAnswer(p)
    }
    return offline(url, opt)
  })
  const { draft } = await api.run(sample)
  await assert.rejects(api.run(edit(draft, "가격만 8500원")), /근거 없는 상품 사실/)
  assert.equal(calls.length, 3)
})
test("binary mask requires two regions, exact matching PNG dimensions", async () => {
  const { default: sharp } = await import("sharp")
  const uri = async (raw) =>
    "data:image/png;base64," +
    (
      await sharp(Buffer.from(raw), {
        raw: { width: 2, height: 1, channels: 3 },
      })
        .png()
        .toBuffer()
    ).toString("base64")
  const b = await uri([0, 0, 0, 255, 255, 255])
  await checkMask(b, b)
  await assert.rejects(checkMask(placeholder, b))
  await assert.rejects(checkMask(b, await uri([0, 0, 0, 120, 120, 120])))
})
test("binary masks accept bounded 2K poster dimensions", async () => {
  const { default: sharp } = await import("sharp")
  const base = await sharp({
    create: {
      width: 1752,
      height: 2336,
      channels: 4,
      background: { r: 230, g: 230, b: 230, alpha: 1 },
    },
  })
    .png()
    .toBuffer()
  const mask = await sharp({
    create: {
      width: 1752,
      height: 2336,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 1 },
    },
  })
    .composite([
      {
        input: {
          create: {
            width: 30,
            height: 30,
            channels: 4,
            background: { r: 255, g: 255, b: 255, alpha: 1 },
          },
        },
        left: 10,
        top: 10,
      },
    ])
    .png()
    .toBuffer()
  const uri = (buffer) => "data:image/png;base64," + buffer.toString("base64")

  await checkMask(uri(base), uri(mask))
})
test("external failures do not expose response text or secrets", async () => {
  const { api } = setup({}, async () =>
    Response.json({ error: "private data" }, { status: 401 }),
  )
  await assert.rejects(
    api.run(sample),
    (e) => e.message.includes("401") && !e.message.includes("private"),
  )
})
test("clarification does not call fal", async () => {
  const { api, calls } = setup({}, async () =>
    googleAnswer({ ...fixture(), question: "어느 가격이 맞나요?", layers: [] }),
  )
  const result = await api.run(sample)
  assert.equal(result.question, "어느 가격이 맞나요?")
  assert.equal(calls.length, 1)
})
test("model cannot insert an unrequested commercial claim", () => {
  const p = fixture()
  p.layers[3].text = "국내산 생딸기 한 잔"
  assert.throws(() => validate(p), /fact/)
})
test("server refuses expired draft before another billed request", async () => {
  let now = 0
  const api = createLive(mockConfig, { send: offline, now: () => now })
  const r = await api.run(sample)
  now = 900001
  await assert.rejects(api.run(edit(r.draft, "가격만 8500원")), /만료/)
  assert.equal(api.status().llm, 4)
})
test("background change preserves source, copy and original bitmap", async () => {
  const { api, calls } = setup({}, async (url, opt) => {
    if (JSON.parse(opt.body).input?.[0]?.text.includes("따뜻하게"))
      return googleAnswer({ ...fixture(), change: "background", bg: "#ffeedd" })
    return offline(url, opt)
  })
  const r = await api.run(sample)
  const updated = await api.run(edit(r.draft, "배경만 따뜻하게"))
  assert.equal(updated.image, r.image)
  assert.equal(updated.design.bg, "#ffeedd")
  assert.equal(calls.length, 3)
})
test("fal timeout consumes reserved attempt without retry", async () => {
  const { api, calls } = setup({}, async (url, opt) => {
    if (url.startsWith("https://fal.run"))
      throw new DOMException("private", "TimeoutError")
    return offline(url, opt)
  })
  await assert.rejects(api.run(sample), /fal 시간 초과/)
  assert.equal(calls.length, 2)
  assert.equal(api.status().images, 1)
})
