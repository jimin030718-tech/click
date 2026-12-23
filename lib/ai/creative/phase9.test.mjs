import test from "node:test"
import assert from "node:assert/strict"
import { literalCopy } from "./previewServer.mjs"
import { fields, reviewDesign } from "./campaign.mjs"
import { posterParts } from "./posterParts.mjs"
import { unsupportedClaims } from "./facts.mjs"

test("launch memo preserves title and price without an invented slogan", () => {
  assert.equal(
    literalCopy("신메뉴 생딸기라떼 6500원 출시"),
    "신메뉴\n생딸기라떼\n6,500원",
  )
  for (const [name, price] of [
    ["생딸기라떼", 6500],
    ["떡볶이", 5500],
    ["크루아상", 4200],
  ])
    assert.equal(
      literalCopy(name + " " + price + "원 홍보 포스터 만들어 줘."),
      name + "\n" + price.toLocaleString("ko-KR") + "원",
    )
  assert.equal(literalCopy("커피 5000원 할인 4000원"), "")
})
test("design language and ingredient claims are distinct", () => {
  const art = "Use organic brush-like edges and warm cream surfaces."
  const design = Object.fromEntries(fields.map((k) => [k, art]))
  assert.deepEqual(unsupportedClaims(art, new Map()), [])
  const report = reviewDesign({
    ...design,
    composition: art + " Add organic milk.",
  })
  assert.equal(report.accepted, true)
  assert.equal(report.design.composition, art)
  assert.equal(report.issues[0].field, "composition")
  assert.ok(unsupportedClaims("cream filling", new Map()).length)
  assert.equal(
    reviewDesign({ ...design, composition: "Add organic milk." }).accepted,
    false,
  )
})
test("separation roles track copy and logo", () => {
  assert.equal(posterParts("파스타", false).length, 4)
  assert.equal(posterParts("파스타\n6,500원", true).length, 6)
})

import sharp from "sharp"
import { registerPoster, separatePoster } from "./posterParts.mjs"
test("a single trailing background can be restored without relaxing alpha or pixel checks", async () => {
  const create = (background) =>
    sharp({ create: { width: 96, height: 128, channels: 4, background } })
      .png()
      .toBuffer()
  const bg = await create("#ffffff"),
    empty = await create("#00000000")
  const rect = async (left, top, color) =>
    sharp(empty)
      .composite([
        {
          input: await sharp({
            create: { width: 24, height: 24, channels: 4, background: color },
          })
            .png()
            .toBuffer(),
          left,
          top,
        },
      ])
      .png()
      .toBuffer()
  const product = await rect(40, 50, "red"),
    title = await rect(10, 8, "black")
  const data = await sharp(bg)
    .composite([{ input: product }, { input: title }])
    .png()
    .toBuffer()
  const usage = {}
  const layers = await separatePoster(
    null,
    { data, copy: "메뉴" },
    usage,
    () => {},
    [empty, product, title, bg],
  )
  assert.deepEqual(
    layers.map((l) => l.id),
    ["background", "product", "title"],
  )
  assert.equal(usage.layerDiagnostics.backgroundFrom, 3)
  assert.equal(layers[2].x, 10 / 96)
  await assert.rejects(registerPoster(data, [empty, product, title, empty], {}))
  await assert.rejects(
    registerPoster(data, [empty, product, title, await create("#000000")], {}),
  )
  await assert.rejects(registerPoster(data, [empty, bg, title, bg], {}))
})

import { extractedCopy } from "./campaign.mjs"
import { validatePlan } from "./livePlan.ts"
import { fixture, memo } from "./fixture.mjs"
test("one-call conversational copy requires literal evidence", () => {
  const input =
    "이번에 우리 카페에서 딸기라떼를 새로 출시했어. 가격은 6500원이고 생딸기를 사용해."
  assert.equal(extractedCopy(input, "딸기라떼"), "딸기라떼\n6,500원")
  assert.throws(() => extractedCopy(input, "우유라떼"))
  assert.throws(() => extractedCopy(input + " 할인 5000원", "딸기라떼"))
})
test("strict studio audits the offending field while preserving visual instructions", () => {
  const plan = fixture(),
    audit = []
  plan.imagePrompt =
    "Use organic brush-like edges and warm cream surfaces. Add organic milk."
  validatePlan(
    plan,
    new Map([["memo", memo]]),
    [],
    "2026-12-22T00:00:00Z",
    undefined,
    { audit },
  )
  assert.equal(
    plan.imagePrompt,
    "Use organic brush-like edges and warm cream surfaces.",
  )
  assert.equal(audit[0].detail, "imagePrompt")
})

test("live art direction: colour codes and shadow motion are not food or seasons", () => {
  for (const sentence of [
    "clean cream (#F4EFE6) inside the upper red mass",
    "warm flour cream #F3ECE1 for the background",
    "contact shadows fall toward the right edge",
    "quiet cream pocket for the title",
    "pale cream guarantees effortless scanning",
  ])
    assert.deepEqual(unsupportedClaims(sentence, new Map()), [])
  for (const sentence of [
    "fall menu",
    "fresh cream #F3ECE1 filling",
    "organic milk",
  ])
    assert.ok(unsupportedClaims(sentence, new Map()).length)
})

import { regenerate } from "./posterParts.mjs"
import { uri } from "./campaign.mjs"
test("regeneration stages a transparent candidate and preserves original layer data", async () => {
  const source = await sharp({
    create: { width: 90, height: 120, channels: 4, background: "#00000000" },
  })
    .png()
    .toBuffer()
  const render = async (color) =>
    sharp(source)
      .composite([
        {
          input: await sharp({
            create: { width: 20, height: 14, channels: 4, background: color },
          })
            .png()
            .toBuffer(),
          left: 8,
          top: 6,
        },
      ])
      .png()
      .toBuffer()
  const base = { data: source, layerWidth: 90, layerHeight: 120 }
  const part = {
    id: "price",
    name: "가격",
    x: 0,
    y: 0,
    src: uri(await render("black")),
  }
  const original = part.src
  const result = await regenerate(
    {
      image: async (prompt, img, usage, opts) => {
        assert.equal(opts.transparent, true)
        assert.deepEqual(opts.referencePhotos, [uri(source)])
        return uri(await render("red"))
      },
    },
    base,
    part,
    "빨간색",
    {},
    () => {},
  )
  assert.equal(part.src, original)
  assert.notEqual(result, original)
  await assert.rejects(
    regenerate(
      { image: async () => original },
      base,
      part,
      "수정",
      {},
      () => {},
    ),
  )
  await assert.rejects(
    regenerate(null, base, { ...part, id: "logo" }, "수정", {}, () => {}),
  )
})
