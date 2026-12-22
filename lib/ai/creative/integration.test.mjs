import test from "node:test"
import assert from "node:assert/strict"
import { mkdir, writeFile, readdir, mkdtemp, rmdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { randomUUID } from "node:crypto"
import { create } from "./engine.ts"
import { memo } from "./fixture.mjs"
import { toEditor, preserveEdits } from "./editorBridge.ts"
import { prune } from "./diagnostics.mjs"
import sharp from "sharp"
import { inspectLayers } from "./layeredArt.mjs"
import { readFile, unlink } from "node:fs/promises"
import { execFileSync } from "node:child_process"
import { mockPlan } from "./mockAction.ts"

test("attachment-only menu keeps price and photo-only does not invent claims", async () => {
  const date = new Date().toISOString()
  const input = { memo: "", edits: [], photos: [], docs: [] }
  const menu = await mockPlan(
    { ...input, docs: [{ id: "doc0", text: "딸기라떼 6500원" }] },
    date,
  )
  assert(menu.design.pages.flat().some((b) => /6,?500원/.test(b.text)))
  const photo = await mockPlan(
    { ...input, photos: [{ id: "photo0", role: "food", ratio: 1 }] },
    date,
  )
  assert.deepEqual(
    photo.design.pages.flat().map((b) => b.role),
    ["photo"],
  )
})

test("only opt-in development captures rejected bytes for offline inspection", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "click-capture-"))
  const png = await sharp({
    create: { width: 100, height: 140, channels: 4, background: "#00000000" },
  })
    .png()
    .toBuffer()
  const url = new URL("./diagnostics.mjs", import.meta.url).href
  const script = `
    import {capture} from "${url}"
    const bytes=Buffer.from("${png.toString("base64")}","base64")
    await capture(bytes,[bytes,bytes,bytes],{background:"missing-pixels"})
  `
  for (const mode of ["production", "development"]) {
    execFileSync(process.execPath, ["--input-type=module", "-e", script], {
      cwd,
      env: { ...process.env, NODE_ENV: mode, CLICK_LAYER_DIAGNOSTICS: "1" },
    })
    if (mode === "production") assert.deepEqual(await readdir(cwd), [])
  }
  const root = join(cwd, ".cache", "creative-failures")
  const [name] = await readdir(root)
  const dir = join(root, name)
  const html = await readFile(join(dir, "index.html"), "utf8")
  assert.match(html, /composite.png/)
  const inputs = await Promise.all(
    ["original", "background", "decoration", "product"].map((k) =>
      readFile(join(dir, k + ".png")),
    ),
  )
  const report = {}
  await assert.rejects(
    inspectLayers(inputs[0], inputs.slice(1), report),
    /배경 투명/,
  )
  assert.equal(report.background, "missing-pixels")
  for (const file of await readdir(dir)) await unlink(join(dir, file))
  for (const folder of [dir, root, join(cwd, ".cache"), cwd])
    await rmdir(folder)
})
const draft = (edits = []) =>
  create({ memo, edits, docs: [], photos: [] }, new Date().toISOString())
test("full-canvas source keeps independent geometry, order and logo", () => {
  const { design } = draft()
  design.pages[0].push({
    role: "photo",
    id: "photo1",
    x: 60,
    y: 84,
    w: 120,
    h: 84,
  })
  const scene = toEditor(
    {
      design,
      image: "original",
      visualLayers: ["background", "decoration", "product"].map((id) => ({
        id,
        image: id,
      })),
      layerEdits: { product: { x: 60, y: 84, visible: false, opacity: 0.35 } },
    },
    [{ id: "photo1", role: "logo", src: "logo" }],
  )
  assert.deepEqual(
    scene.layers.slice(0, 3).map((l) => l.kind),
    ["background", "decoration", "product"],
  )
  assert.equal(scene.originalImage, "original")
  const p = scene.layers[2]
  assert.deepEqual([p.x, p.y, p.visible, p.opacity], [0.1, 0.1, false, 0.35])
  assert.equal(scene.layers.at(-1).kind, "logo")
})
test("price revision preserves manual changes and initial scene", () => {
  const original = toEditor(draft())
  const edited = structuredClone(original)
  edited.layers.reverse()
  edited.layers[0].w = 0.31
  const next = preserveEdits(
    original,
    edited,
    toEditor(draft(["가격만 8500원으로 변경"])),
  )
  assert.equal(next.layers[0].w, 0.31)
  assert.equal(next.layers[0].id, edited.layers[0].id)
  assert(next.layers.some((l) => l.text === "8,500원"))
  assert(original.layers.some((l) => l.text === "6,500원"))
})
test("diagnostics expire after one day and reserve space before write", async () => {
  const dir = await mkdtemp(join(tmpdir(), "click-test-"))
  for (const date of [Date.now(), Date.now() - 86400001]) {
    const folder = join(dir, date + "-" + randomUUID())
    await mkdir(folder)
    await writeFile(join(folder, "original.png"), "x")
  }
  await prune(dir)
  assert.equal((await readdir(dir)).length, 1)
  await prune(dir, 100 * 1024 ** 2)
  await rmdir(dir)
})
