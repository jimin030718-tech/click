import test, { after } from "node:test"
import assert from "node:assert/strict"
import sharp from "sharp"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { previewGet, previewPost } from "./previewServer.mjs"
import { createTransport, png } from "./transport.mjs"
import { uri } from "./campaign.mjs"
import { posterParts } from "./posterParts.mjs"
import { currentPrice, fitPrice, parsePrice, priceInput } from "./priceEdit.mjs"
import { checkGhost, compareOutside, judgeText, renderScene } from "./priceProof.mjs"
import { claim, slotStatus } from "./phase10Slots.mjs"

// 외부 요청은 전부 여기서 막고 셉니다. 실제 fal 주소로 나가는 요청은 없습니다.
const W = 1200,
  H = 1600
const calls = []
let answer
globalThis.fetch = async (url, options) => {
  calls.push({ url: String(url), body: JSON.parse(options.body) })
  return answer(calls.at(-1))
}
const reply = (image) =>
  Response.json({ images: [{ url: uri(image) }], usage: { cost: 0.05 } })

const solid = (width, height, background) =>
  sharp({ create: { width, height, channels: 4, background } }).png().toBuffer()
const place = async (width, height, items, background = "#00000000") =>
  sharp(await solid(width, height, background))
    .composite(items)
    .png()
    .toBuffer()
// 글꼴에 의존하지 않도록 막대 네 개를 가격 글자로 씁니다.
const glyphs = async (width, height, color, background) =>
  place(
    width,
    height,
    await Promise.all(
      [0, 1, 2, 3].map(async (i) => ({
        input: await solid(Math.round(width * 0.14), Math.round(height * 0.6), color),
        left: Math.round(width * (0.12 + i * 0.2)),
        top: Math.round(height * 0.2),
      })),
    ),
    background,
  )

const layers = {
  background: await solid(W, H, "#f4e9d8"),
  decoration: await solid(W, H, "#00000000"),
  product: await place(W, H, [{ input: await solid(500, 500, "#b02030"), left: 350, top: 600 }]),
  title: await place(W, H, [{ input: await solid(600, 120, "#203020"), left: 300, top: 150 }]),
  price: await place(W, H, [{ input: await glyphs(500, 200, "#7a1020"), left: 350, top: 1250 }]),
}
const poster = await place(
  W,
  H,
  ["product", "title", "price"].map((id) => ({ input: layers[id] })),
  "#f4e9d8",
)
const memo = "생딸기라떼 6500원 홍보 포스터 만들어 줘."
const sha = (text) => createHash("sha256").update(text).digest("hex")
const home = process.cwd()
const roots = []
function workspace({ ghost = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), "click-p10-"))
  roots.push(root)
  const generate = join(
    root,
    ".tmp-phase9",
    "generate-" + sha(JSON.stringify([memo, "생딸기라떼\n6,500원", null, null])),
  )
  mkdirSync(generate, { recursive: true })
  writeFileSync(join(generate, "result.png"), poster)
  writeFileSync(
    join(generate, "review.json"),
    JSON.stringify({ final: { copy: "생딸기라떼\n6,500원" } }),
  )
  const split = join(root, ".tmp-phase9", "split-" + sha(poster))
  mkdirSync(split)
  writeFileSync(join(split, "usage.json"), "{}")
  for (const part of posterParts("6,500원", false))
    writeFileSync(
      join(split, part.id + ".png"),
      ghost && part.id === "background" ? ghostBackground : layers[part.id],
    )
  process.chdir(root)
  for (const [name, value] of Object.entries({
    NODE_ENV: "development",
    CLICK_PHASE7: "live",
    CLICK_AI_MODE: "live",
    CLICK_PHASE9: "live",
    CLICK_P9_GENERATE: "0",
    CLICK_P9_SPLIT: "0",
    CLICK_P9_EDIT: "0",
    CLICK_P10_PRICE: "0",
    CLICK_P10_REGION: "0",
    FAL_KEY: "test-only",
    VERCEL: "",
  }))
    process.env[name] = value
  calls.length = 0
  return root
}
const ghostBackground = await place(
  W,
  H,
  [{ input: layers.price }],
  "#f4e9d8",
)
after(() => {
  process.chdir(home)
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

async function send(fields) {
  const form = new FormData()
  for (const [key, value] of Object.entries({
    mode: process.env.CLICK_PHASE9 === "review" ? "review" : "live",
    memo: "객체 편집",
    consent: "yes",
    ...fields,
  }))
    form.set(key, value)
  const packed = new Response(form)
  const bytes = Buffer.from(await packed.arrayBuffer())
  const response = await previewPost(
    new Request("http://localhost:3199/api/creative-preview", {
      method: "POST",
      headers: {
        host: "localhost:3199",
        origin: "http://localhost:3199",
        "content-type": packed.headers.get("content-type"),
        "content-length": String(bytes.length),
      },
      body: bytes,
    }),
  )
  assert.equal(response.status, 200)
  return JSON.parse((await response.text()).trim().split("\n").at(-1))
}
async function open() {
  const frame = await send({ action: "generate", memo, resume: "yes" })
  assert.equal(frame.error, undefined)
  const { parts, error } = await send({ action: "split", id: frame.id })
  assert.equal(error, undefined)
  return { frame, parts }
}
const sceneOf = (parts, change = {}) =>
  JSON.stringify({
    version: 3,
    parts: parts.map(({ id, dx, dy, size, angle, opacity, visible }) => ({
      id, dx, dy, size, angle, opacity, visible,
      ...(id === "price" ? change : {}),
    })),
  })
const folder = (root, kind) =>
  join(
    root,
    ".tmp-phase10",
    readdirSync(join(root, ".tmp-phase10")).find((name) => new RegExp("^" + kind + "-").test(name)),
  )

test("price text is parsed without guessing", () => {
  assert.equal(parsePrice("8500"), "8,500원")
  assert.equal(parsePrice("8,500원"), "8,500원")
  assert.equal(parsePrice("₩ 12,000"), "12,000원")
  for (const bad of ["", "0원", "팔천원", "8,50원", "8,500원 할인", "-3000"])
    assert.throws(() => parsePrice(bad))
  assert.equal(currentPrice("생딸기라떼\n6,500원"), "6,500원")
  assert.equal(currentPrice("₩"), null)
  assert.throws(() => currentPrice("라떼 6,500원\n케이크 7,000원"))
})

test("route A: free check, one approved call, same slot geometry and untouched layers", async () => {
  const root = workspace()
  answer = async () => reply(await glyphs(1024, 410, "#7a1022"))
  const { frame, parts } = await open()
  assert.deepEqual(parts.map((p) => p.id), ["background", "product", "title", "price"])
  const checked = (await send({ action: "priceCheck", id: frame.id, price: "8500", consent: "" })).check
  assert.equal(checked.price, "8,500원")
  assert.equal(checked.previous, "6,500원")
  assert.equal(checked.ghost.verdict, "clear")
  assert.equal(checked.objectSlot.ready, false)
  assert.equal(checked.saved, false)

  // 승인량 0에서는 요청도, 저장 폴더도 만들지 않습니다.
  const request = { action: "price", id: frame.id, price: "8,500원", scene: sceneOf(parts, { dx: 5, dy: -4, size: 120, angle: 15 }) }
  assert.match((await send(request)).error, /승인 횟수/)
  assert.equal(existsSync(join(root, ".tmp-phase10")), false)
  assert.equal(calls.length, 0)

  process.env.CLICK_P10_PRICE = "1"
  assert.match((await send({ ...request, consent: "" })).error, /동의/)
  // 잘못된 캔버스 상태는 승인을 쓰기 전에 걸러집니다.
  assert.match((await send({ ...request, scene: sceneOf(parts, { visible: false }) })).error, /표시한 뒤/)
  assert.match((await send({ ...request, scene: sceneOf(parts, { dx: 190 }) })).error, /포스터 밖/)
  assert.equal(slotStatus("price").used, false)

  const result = await send(request)
  assert.equal(result.error, undefined)
  assert.equal(calls.length, 1)
  const { url, body } = calls[0]
  assert.equal(url, "https://fal.run/google/nano-banana-3/edit")
  assert.equal(body.background, "transparent")
  assert.equal(body.output_format, "png")
  assert.equal(body.num_images, 1)
  assert.equal(body.resolution, "1K")
  assert.equal(body.image_urls.length, 1)
  assert.equal("mask_url" in body, false)
  assert.match(body.prompt, /"8,500원" instead of "6,500원"/)

  const original = parts.find((p) => p.id === "price")
  assert.deepEqual(png(result.candidate).subarray(16, 24), png(original.src).subarray(16, 24))
  assert.equal(result.report.changedOutside, 0)
  assert.ok(result.report.changedInside > 0)
  assert.equal(result.report.text.status, "human")
  assert.equal(result.usage.falCostUSD, 0.05)
  const saved = folder(root, "price")
  for (const file of ["model.png", "candidate.png", "before.png", "after.png", "hidden.png", "difference.png", "comparison.png", "comparison-price.png", "report.json", "scene.json", "usage.json"])
    assert.ok(existsSync(join(saved, file)), file)
  // 저장된 PNG를 다시 읽어 별도로 계산해도 바깥 차이는 0이어야 합니다.
  const again = await compareOutside(
    readFileSync(join(saved, "before.png")),
    readFileSync(join(saved, "after.png")),
    result.report.area,
  )
  assert.equal(again.changedOutside, 0)
  const scene = JSON.parse(readFileSync(join(saved, "scene.json"), "utf8"))
  assert.equal(scene.version, 3)
  assert.equal(scene.parts.find((p) => p.id === "price").angle, 15)
  assert.equal(scene.parts.find((p) => p.id === "price").x, original.x)

  // 같은 요청은 저장된 응답을 재검사하고, 다른 요청은 차단합니다.
  const second = await send(request)
  assert.equal(second.report.reused, true)
  assert.equal(second.usage.imageCalls, 0)
  assert.match((await send({ ...request, price: "9,000원" })).error, /승인 횟수/)
  process.env.CLICK_PHASE9 = "review"
  const reopened = await open()
  const replayed = await send({ ...request, id: reopened.frame.id, consent: "" })
  assert.equal(replayed.report?.reused, true)
  assert.match((await send({ ...request, id: reopened.frame.id, price: "9,000원" })).error, /저장된 수정 결과/)
  assert.equal(calls.length, 1)
})

test("route A failure keeps the original, never retries and never falls through to route B", async () => {
  const root = workspace()
  process.env.CLICK_P10_PRICE = "1"
  process.env.CLICK_P10_REGION = "1"
  // 투명 배경을 주지 않은 응답
  answer = async () => reply(await solid(1024, 410, "#ffffff"))
  const { frame, parts } = await open()
  const region = { action: "edit", route: "price", price: "8,500원", id: frame.id, confirmed: "yes", rect: JSON.stringify({ x: 330, y: 1230, width: 540, height: 240 }) }
  assert.match((await send(region)).error, /다시 만들 수 없을 때만/)
  const request = { action: "price", id: frame.id, price: "8,500원", scene: sceneOf(parts) }
  assert.match((await send(request)).error, /투명하지 않습니다/)
  assert.equal(calls.length, 1)
  assert.ok(existsSync(join(folder(root, "price"), "model.png")))
  assert.match((await send(request)).error, /투명하지 않습니다/)
  assert.equal(calls.length, 1)
  assert.equal(slotStatus("region").used, false)

  // 사용자가 따로 요청했을 때만 영역 수정이 한 번 실행됩니다.
  answer = async () => reply(await solid(W, H, "#00aa55"))
  const edited = await send(region)
  assert.equal(edited.error, undefined)
  assert.equal(calls.length, 2)
  assert.match(calls[1].body.mask_url, /^data:image\/png/)
  assert.equal("image_size" in calls[1].body, false)
  assert.equal(edited.report.route, "B")
  assert.equal(edited.report.changedOutside, 0)
  const image = Buffer.from(
    await (
      await previewGet(
        new Request("http://localhost:3199/api/creative-preview?id=" + edited.id, { headers: { host: "localhost:3199" } }),
      )
    ).arrayBuffer(),
  )
  const proof = await compareOutside(poster, image, JSON.parse(region.rect))
  assert.equal(proof.changedOutside, 0)
  assert.equal(proof.changedInside, 540 * 240)
  assert.equal((await send(region)).usage.imageCalls, 0)
  assert.equal(calls.length, 2)
})

test("a failed provider request consumes the slot once", async () => {
  workspace()
  process.env.CLICK_P10_PRICE = "1"
  answer = () => new Response("{}", { status: 500 })
  const { frame, parts } = await open()
  const request = { action: "price", id: frame.id, price: "8,500원", scene: sceneOf(parts) }
  assert.match((await send(request)).error, /HTTP 500/)
  assert.match((await send(request)).error, /중복 호출/)
  assert.equal(calls.length, 1)
})

test("a ghost price needs a human decision before any paid call", async () => {
  workspace({ ghost: true })
  process.env.CLICK_P10_PRICE = "1"
  answer = async () => reply(await glyphs(1024, 410, "#7a1022"))
  const { frame, parts } = await open()
  const checked = (await send({ action: "priceCheck", id: frame.id, price: "8,500원" })).check
  assert.equal(checked.ghost.verdict, "suspected")
  const request = { action: "price", id: frame.id, price: "8,500원", scene: sceneOf(parts) }
  assert.match((await send(request)).error, /잔상/)
  assert.equal(calls.length, 0)
  assert.equal((await send({ ...request, ghostConfirmed: "yes" })).error, undefined)
})

test("price cannot bypass its approval through the generic object route", async () => {
  workspace()
  process.env.CLICK_P9_EDIT = "1"
  const { frame } = await open()
  const result = await send({ action: "object", id: frame.id, part: "price", instruction: "8,500원으로" })
  assert.match(result.error, /새 가격 입력란/)
  assert.equal(calls.length, 0)
})

test("fitPrice rejects clipped, empty, unchanged and badly shaped lettering", async () => {
  const src = await glyphs(500, 200, "#7a1020")
  const trimmed = await sharp(src).trim().png().toBuffer()
  const part = { src: uri(trimmed) }
  await assert.rejects(fitPrice(await solid(400, 160, "#00000000"), part), /비어/)
  await assert.rejects(fitPrice(trimmed, part), /가장자리/)
  await assert.rejects(fitPrice(src, part), /변화가 없습니다/)
  const tall = await place(400, 400, [{ input: await solid(40, 300, "#7a1020"), left: 180, top: 50 }])
  await assert.rejects(fitPrice(tall, part), /비율/)
  const blue = await fitPrice(await glyphs(1000, 400, "#0000ff"), part)
  assert.ok(blue.warnings.some((w) => w.includes("색")))
})

test("light and dark lettering both get a contrasting backing", async () => {
  for (const [color, dark] of [["#ffffff", true], ["#101010", false]]) {
    const { image, ratio } = await priceInput({ src: uri(await glyphs(500, 200, color)) })
    const [pixel] = await sharp(image).raw().toBuffer()
    assert.equal(pixel < 128, dark)
    assert.ok(["16:9", "21:9"].includes(ratio), ratio)
  }
})

test("scene rendering follows visibility, movement and clipping", async () => {
  const part = { id: "a", src: uri(await solid(20, 10, "#ff0000")), x: 0.1, y: 0.1, w: 0.2, h: 0.1, dx: 0, dy: 0, size: 100, angle: 0, opacity: 1, visible: true }
  assert.deepEqual((await renderScene([part], 100, 100)).boxes.a, { x: 10, y: 10, width: 20, height: 10 })
  assert.deepEqual((await renderScene([{ ...part, dx: 80, angle: 90 }], 100, 100)).boxes.a, { x: 95, y: 5, width: 5, height: 20 })
  assert.deepEqual((await renderScene([{ ...part, visible: false }], 100, 100)).boxes, {})
})

test("ghost and outside checks detect real leftovers", async () => {
  const layer = await glyphs(400, 160, "#7a1020")
  const clean = await solid(400, 160, "#f4e9d8")
  const original = await place(400, 160, [{ input: layer }], "#f4e9d8")
  assert.equal((await checkGhost(original, clean, layer)).verdict, "clear")
  assert.equal((await checkGhost(original, original, layer)).verdict, "suspected")
  // 숫자 하나만 절반 농도로 남은 경우
  const faint = await place(400, 160, [{ input: await solid(56, 96, "#b77c7c"), left: 48, top: 32 }], "#f4e9d8")
  assert.equal((await checkGhost(original, faint, layer)).verdict, "suspected")
  assert.equal((await compareOutside(clean, faint, { x: 0, y: 0, width: 48, height: 160 })).changedOutside, 56 * 96)
})

test("OCR agreement is never assumed", () => {
  assert.equal(judgeText("8,500원", "8,500원", "6,500원").status, "match")
  assert.equal(judgeText("8,500원", "8,500원").status, "match")
  for (const text of [null, "", "8,50원", "6,500원", "8,500원 1"])
    assert.equal(judgeText(text, "8,500원", "6,500원").status, "human")
})

test("simultaneous claims yield one call and transport defaults are unchanged", async () => {
  const root = mkdtempSync(join(tmpdir(), "click-p10-"))
  roots.push(root)
  const options = { root, env: { CLICK_P10_PRICE: "1" } }
  assert.equal(claim("price", "a", options).cached, null)
  assert.throws(() => claim("price", "b", options))
  assert.throws(() => claim("price", "a", options))
  for (const value of [undefined, "0", "2", "yes"])
    assert.equal(slotStatus("region", root, { CLICK_P10_REGION: value }).ready, false)
  let body
  await createTransport({ fal: "test" }, async (_, init) => {
    body = JSON.parse(init.body)
    return reply(await solid(64, 64, "#ffffff"))
  }).image("p", undefined, { imageCalls: 0 })
  assert.equal(body.aspect_ratio, "1:1")
  assert.equal(body.thinking_level, "minimal")
})
