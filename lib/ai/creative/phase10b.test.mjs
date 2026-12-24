import test from "node:test"
import assert from "node:assert/strict"
import sharp from "sharp"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { png } from "./transport.mjs"
import { uri } from "./campaign.mjs"
import { currentTitle, fitText, parseTitle, textPrompt } from "./textEdit.mjs"
import { alignmentOf, widenBox, widthRatio } from "./textBox.mjs"
import { checkReveal, compareOutside, judgeText } from "./textProof.mjs"
import { slotStatus } from "./phase10Slots.mjs"
import { W, H, calls, folder, glyphs, layers, open, place, reply, respond, sceneOf, send, solid, workspace } from "./phase10Fixture.mjs"

// 글자 높이는 그대로 두고 폭만 ratio배인 새 상품명 응답
const line = async (ratio, height = 120) => {
  const width = Math.round(600 * ratio)
  return place(width + 200, height + 200, [
    { input: await solid(width, height, "#203022"), left: 100, top: 100 },
  ])
}

test("titles accept a plain name only and never guess the original", () => {
  assert.equal(parseTitle("  딸기  우유라떼 "), "딸기 우유라떼")
  assert.equal(parseTitle("딸기라떼".normalize("NFD")), "딸기라떼")
  for (const bad of ["", "123", "딸기라떼 5,000원", "딸기라떼 할인", "딸기\n라떼", "<b>라떼</b>", "가".repeat(21)])
    assert.throws(() => parseTitle(bad))
  assert.equal(currentTitle("생딸기라떼\n6,500원"), "생딸기라떼")
  assert.throws(() => currentTitle("₩"), /확인할 수 없어/)
  assert.throws(() => currentTitle("신메뉴\n생딸기라떼\n6,500원"), /다른 문구/)
})

test("width estimates decide when the box needs a decision", () => {
  assert.ok(widthRatio("12,000원", "9,900원") > 1.08)
  assert.ok(Math.abs(widthRatio("딸기우유라떼", "생딸기라떼") - 1.2) < 1e-9)
  assert.equal(widthRatio("8,500원", "6,500원"), 1)
  assert.ok(widthRatio("딸기라떼", "생딸기라떼") < 1)
})

test("widening keeps the anchored edge, also when rotated and scaled", () => {
  const original = { x: 0.7, y: 0.5, w: 0.2, h: 0.1 }
  const part = { ...original, dx: 0, dy: 0, size: 100, angle: 0 }
  assert.equal(alignmentOf(original), "right")
  assert.equal(alignmentOf({ x: 0.2, w: 0.6 }), "center")
  assert.equal(alignmentOf({ x: 0.05, w: 0.3 }), "left")
  const plain = widenBox(part, original, 40, "right", 1000, 1000)
  assert.ok(Math.abs(plain.x + plain.w - 0.9) < 1e-9)
  const edge = (box, { size, angle }) => {
    const a = (angle * Math.PI) / 180,
      half = (box.w * size) / 200
    return [box.x + box.w / 2 + half * Math.cos(a), box.y + box.h / 2 + half * Math.sin(a)]
  }
  const turned = { ...part, size: 150, angle: 30 }
  const wide = widenBox(turned, original, 40, "right", 1000, 1000)
  edge(wide, turned).forEach((v, i) => assert.ok(Math.abs(v - edge(original, turned)[i]) < 1e-9))
})

test("title: own approval, recorded fact, same letter height and nothing else changes", async () => {
  const root = workspace()
  respond(async () => reply(await line(0.8)))
  const { frame, parts } = await open()
  const request = { action: "text", part: "title", id: frame.id, value: "딸기라떼", scene: sceneOf(parts) }
  // 가격 승인으로 상품명을 호출할 수 없습니다.
  process.env.CLICK_P10_PRICE = "1"
  assert.match((await send(request)).error, /CLICK_P10_NAME/)
  assert.equal(calls.length, 0)
  const { check } = await send({ ...request, action: "textCheck", consent: "" })
  assert.equal(check.previous, "생딸기라떼")
  assert.equal(check.wide, null)
  assert.equal(check.region, undefined)
  assert.equal(check.ghost.verdict, "clear")

  process.env.CLICK_P10_NAME = "1"
  const result = await send(request)
  assert.equal(result.error, undefined)
  assert.equal(calls.length, 1)
  assert.equal(slotStatus("price").used, false)
  assert.equal(calls[0].body.background, "transparent")
  assert.match(calls[0].body.prompt, /"딸기라떼" instead of "생딸기라떼"/)
  assert.match(calls[0].body.prompt, /Characters in order: 딸, 기, 라, 떼/)
  const title = parts.find((p) => p.id === "title")
  for (const key of ["x", "y", "w", "h"]) assert.equal(result.edit[key], title[key])
  assert.equal(result.report.changedOutside, 0)
  assert.equal(result.report.occupied.height, 120)
  assert.equal(result.report.occupied.width, 480)
  assert.equal(result.report.occupied.x, 60)
  assert.equal(result.report.text.status, "human")
  const facts = JSON.parse(readFileSync(join(folder(root, "name"), "facts.json"), "utf8"))
  assert.equal(facts.field, "productName")
  assert.equal(facts.value, "딸기라떼")
  assert.equal(facts.source, "user-input")
  assert.equal((await send(request)).report.reused, true)
  assert.equal(calls.length, 1)
})

test("title growth: preview is free, no silent widening or shrinking, agreed box is used exactly", async () => {
  const root = workspace()
  process.env.CLICK_P10_NAME = "1"
  respond(async () => reply(await line(1.2)))
  const { frame, parts } = await open()
  const request = { action: "text", part: "title", id: frame.id, value: "딸기우유라떼", scene: sceneOf(parts) }
  const { check } = await send({ ...request, action: "textCheck", consent: "" })
  assert.equal(check.wide.align, "center")
  assert.equal(check.wide.outside, false)
  assert.deepEqual(check.wide.overlaps, [])
  assert.match(check.wide.preview, /^data:image\/webp/)
  assert.match((await send(request)).error, /먼저 선택/)
  assert.match((await send({ ...request, fit: "wide" })).error, /미리보기와 상자가 다릅니다/)
  // 미리보기 뒤에 객체를 움직였다면 다시 동의해야 합니다.
  assert.match(
    (await send({ ...request, fit: "wide", agreed: check.wide.key, scene: sceneOf(parts, { dx: 3 }, "title") })).error,
    /미리보기와 상자가 다릅니다/,
  )
  assert.equal(calls.length, 0)
  assert.equal(slotStatus("name").used, false)

  const result = await send({ ...request, fit: "wide", agreed: check.wide.key })
  assert.equal(result.error, undefined)
  assert.equal(calls.length, 1)
  assert.match(calls[0].body.prompt, /do not condense or shrink/)
  assert.equal(png(result.edit.src).readUInt32BE(16), 720)
  assert.ok(Math.abs(result.edit.w - 0.6) < 1e-9)
  assert.ok(Math.abs(result.edit.x + result.edit.w / 2 - 0.5) < 1e-9)
  assert.equal(result.report.occupied.height, 120)
  assert.equal(result.report.area.width, 720)
  assert.equal(result.report.changedOutside, 0)
  const saved = folder(root, "name")
  const proof = await compareOutside(
    readFileSync(join(saved, "before.png")),
    readFileSync(join(saved, "after.png")),
    result.report.area,
  )
  assert.equal(proof.changedOutside, 0)
  // 저장된 응답은 원래 상자에도 무료로 다시 맞출 수 있습니다.
  const kept = await send({ ...request, fit: "keep" })
  assert.equal(kept.report.fit, "keep")
  assert.equal(kept.edit.w, 0.5)
  assert.ok(kept.report.occupied.height < 110)
  assert.ok(kept.report.warnings.some((w) => w.includes("작아졌습니다")))
  assert.equal(calls.length, 1)

  // 적용한 상품명은 이어지는 가격 검사와 합성에 그대로 쓰입니다.
  process.env.CLICK_P10_PRICE = "1"
  respond(async () => reply(await glyphs(1024, 410, "#7a1022")))
  const scene = sceneOf(parts, { edit: result.edit.key }, "title")
  const price = await send({ action: "text", part: "price", id: frame.id, value: "8,500원", scene })
  assert.equal(price.error, undefined)
  const inherited = await compareOutside(
    readFileSync(join(saved, "after.png")),
    readFileSync(join(folder(root, "price"), "before.png")),
    { x: 0, y: 0, width: 1, height: 1 },
  )
  assert.equal(inherited.changedOutside, 0)
  assert.match(
    (await send({ action: "textCheck", part: "price", id: frame.id, value: "8,500원", scene: sceneOf(parts, { edit: "forged" }, "title") })).error,
    /캔버스 상태/,
  )
})

test("9,900 to 12,000 grows inward and reports overlap or leaving the poster", async () => {
  // 가격을 오른쪽 아래로 옮긴 포스터. 원래 가격은 9,900원입니다.
  const price = await place(W, H, [{ input: await glyphs(400, 160, "#7a1020"), left: 740, top: 1300 }])
  const moved = await place(W, H, [{ input: layers.product }, { input: layers.title }, { input: price }], "#f4e9d8")
  workspace({ copy: "생딸기라떼\n9,900원", replace: { price }, image: moved })
  process.env.CLICK_P10_PRICE = "1"
  const { frame, parts } = await open()
  const ask = async (change) =>
    (await send({ action: "textCheck", part: "price", id: frame.id, value: "12000", scene: sceneOf(parts, change), consent: "" })).check
  const plain = await ask({})
  assert.equal(plain.value, "12,000원")
  assert.equal(plain.previous, "9,900원")
  assert.equal(plain.wide.align, "right")
  const part = parts.find((p) => p.id === "price")
  assert.ok(Math.abs(plain.wide.box.x + plain.wide.box.w - (part.x + part.w)) < 1e-9)
  assert.deepEqual(plain.wide.overlaps, [])
  // 왼쪽이 상품에 닿으면 비어 있는 오른쪽으로 넓힙니다.
  const beside = await ask({ dy: -30 })
  assert.equal(beside.wide.align, "left")
  assert.deepEqual(beside.wide.overlaps, [])
  // 양쪽 모두 상품이면 겹친다고 알려 줍니다.
  const over = await ask({ dy: -30, dx: -20 })
  assert.equal(over.wide.overlaps[0].name, "주요 상품")
  // 확대해서 어느 쪽으로 넓혀도 밖으로 나가면 넓히기를 거절하고 승인도 쓰지 않습니다.
  const large = { size: 380, dx: -30 }
  const out = await ask(large)
  assert.equal(out.wide.outside, true)
  const refused = await send({ action: "text", part: "price", id: frame.id, value: "12,000원", fit: "wide", agreed: out.wide.key, scene: sceneOf(parts, large) })
  assert.match(refused.error, /포스터 밖/)
  assert.equal(slotStatus("price").used, false)
  assert.equal(calls.length, 0)

  respond(async () => reply(await glyphs(1164, 400, "#7a1020")))
  const done = await send({ action: "text", part: "price", id: frame.id, value: "12,000원", fit: "wide", agreed: plain.wide.key, scene: sceneOf(parts) })
  assert.equal(done.error, undefined)
  assert.equal(done.report.changedOutside, 0)
  assert.ok(done.edit.w > part.w)
})

test("revealed areas: clean layers pass, leftovers and flat patches are reported", async () => {
  workspace()
  const clean = await open()
  for (const id of ["product", "title", "price"]) assert.equal(clean.reveal[id].verdict, "clear", id)
  // 상품 자리를 다른 색으로 때운 배경
  const patched = await place(W, H, [{ input: await solid(500, 500, "#b9c4d0"), left: 350, top: 600 }], "#f4e9d8")
  workspace({ replace: { background: patched } })
  const bad = await open()
  assert.equal(bad.reveal.product.verdict, "suspected")
  assert.match(bad.reveal.product.image, /^data:image\/png/)
  assert.equal(bad.reveal.title.verdict, "clear")
  assert.equal(calls.length, 0)
})

test("reveal check ignores a natural background edge but catches holes and ghosts", async () => {
  const layer = await place(600, 600, [{ input: await solid(260, 400, "#b02030"), left: 170, top: 100 }])
  const scene = await place(600, 600, [{ input: await solid(600, 300, "#a61c2c"), left: 0, top: 300 }], "#f6f1ea")
  assert.equal((await checkReveal(scene, layer)).verdict, "clear")
  const ghost = await sharp(scene).composite([{ input: await sharp(layer).ensureAlpha(0.5).png().toBuffer() }]).png().toBuffer()
  assert.equal((await checkReveal(await sharp(ghost).composite([{ input: layer }]).png().toBuffer(), layer)).verdict, "suspected")
  const hole = await sharp(scene).composite([{ input: await solid(60, 60, "#ffffff"), left: 250, top: 200, blend: "dest-out" }]).png().toBuffer()
  const result = await checkReveal(hole, layer)
  assert.equal(result.verdict, "suspected")
  assert.equal(result.transparentPixels, 3600)
})

test("shape check follows the expected text length", async () => {
  const part = { src: uri(await solid(600, 120, "#203020")), x: 0.05, w: 0.5 }
  const short = await fitText(await line(0.4), part, { ratio: 0.4 })
  assert.equal(short.occupied.x, 0)
  assert.equal(short.occupied.height, 120)
  await assert.rejects(fitText(await line(0.4), part, { ratio: 1 }), /비율/)
})

test("title OCR must match every syllable", () => {
  assert.equal(judgeText("딸기 우유라떼", "딸기우유라떼", "생딸기라떼", "title").status, "match")
  for (const text of ["딸기우유라테", "", null, "생딸기라떼", "딸기우유라떼 NEW"])
    assert.equal(judgeText(text, "딸기우유라떼", "생딸기라떼", "title").status, "human")
  assert.doesNotMatch(textPrompt("title", "딸기라떼", "생딸기라떼"), /Digits/)
})
