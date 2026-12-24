// Phase 10 mock 테스트 공용 자료. 외부 요청은 전부 가짜 fal이 받습니다.
import { after } from "node:test"
import assert from "node:assert/strict"
import sharp from "sharp"
import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { previewPost } from "./previewServer.mjs"
import { uri } from "./campaign.mjs"
import { posterParts } from "./posterParts.mjs"
import { tools } from "./priceCheck.mjs"

// 막대 그림에는 읽을 글자가 없으므로 가격 OCR을 실행하지 않습니다.
tools.ocr = async () => null

// 외부 요청은 전부 여기서 막고 셉니다. 실제 fal 주소로 나가는 요청은 없습니다.
export const W = 1200,
  H = 1600
export const calls = []
let answer
export const respond = (next) => {
  answer = next
}
globalThis.fetch = async (url, options) => {
  calls.push({ url: String(url), body: JSON.parse(options.body) })
  return answer(calls.at(-1))
}
export const reply = (image) =>
  Response.json({ images: [{ url: uri(image) }], usage: { cost: 0.05 } })

export const solid = (width, height, background) =>
  sharp({ create: { width, height, channels: 4, background } }).png().toBuffer()
export const place = async (width, height, items, background = "#00000000") =>
  sharp(await solid(width, height, background))
    .composite(items)
    .png()
    .toBuffer()
// 글꼴에 의존하지 않도록 막대 네 개를 가격 글자로 씁니다.
export const glyphs = async (width, height, color, background) =>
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

export const layers = {
  background: await solid(W, H, "#f4e9d8"),
  decoration: await solid(W, H, "#00000000"),
  product: await place(W, H, [{ input: await solid(500, 500, "#b02030"), left: 350, top: 600 }]),
  title: await place(W, H, [{ input: await solid(600, 120, "#203020"), left: 300, top: 150 }]),
  price: await place(W, H, [{ input: await glyphs(500, 200, "#7a1020"), left: 350, top: 1250 }]),
}
export const poster = await place(
  W,
  H,
  ["product", "title", "price"].map((id) => ({ input: layers[id] })),
  "#f4e9d8",
)
const memo = "생딸기라떼 6500원 홍보 포스터 만들어 줘."
const sha = (text) => createHash("sha256").update(text).digest("hex")
const home = process.cwd()
export const roots = []
export function workspace({ ghost = false, copy = "생딸기라떼\n6,500원", replace = {}, image = poster } = {}) {
  const root = mkdtempSync(join(tmpdir(), "click-p10-"))
  roots.push(root)
  const generate = join(
    root,
    ".tmp-phase9",
    "generate-" + sha(JSON.stringify([memo, "생딸기라떼\n6,500원", null, null])),
  )
  mkdirSync(generate, { recursive: true })
  writeFileSync(join(generate, "result.png"), image)
  writeFileSync(
    join(generate, "review.json"),
    JSON.stringify({ final: { copy } }),
  )
  const split = join(root, ".tmp-phase9", "split-" + sha(image))
  mkdirSync(split)
  writeFileSync(join(split, "usage.json"), "{}")
  for (const part of posterParts("6,500원", false))
    writeFileSync(
      join(split, part.id + ".png"),
      replace[part.id] ??
        (ghost && part.id === "background" ? ghostBackground : layers[part.id]),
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
    CLICK_P10_NAME: "0",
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

export async function send(fields) {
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
export async function open() {
  const frame = await send({ action: "generate", memo, resume: "yes" })
  assert.equal(frame.error, undefined)
  const { parts, reveal, error } = await send({ action: "split", id: frame.id })
  assert.equal(error, undefined)
  return { frame, parts, reveal }
}
export const sceneOf = (parts, change = {}, id = "price") =>
  JSON.stringify({
    version: 3,
    parts: parts.map((part) => ({
      id: part.id,
      dx: part.dx,
      dy: part.dy,
      size: part.size,
      angle: part.angle,
      opacity: part.opacity,
      visible: part.visible,
      ...(part.id === id ? change : {}),
    })),
  })
export const folder = (root, kind) =>
  join(
    root,
    ".tmp-phase10",
    readdirSync(join(root, ".tmp-phase10")).find((name) => new RegExp("^" + kind + "-").test(name)),
  )
