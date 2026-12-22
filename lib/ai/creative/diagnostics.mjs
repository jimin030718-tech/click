import {
  mkdir,
  readdir,
  stat,
  unlink,
  writeFile,
  rmdir,
} from "node:fs/promises"
import { randomUUID } from "node:crypto"
import { join } from "node:path"
import sharp from "sharp"

const root = join(process.cwd(), ".cache", "creative-failures")
const names = [
  "original.png",
  "background.png",
  "decoration.png",
  "product.png",
  "composite.png",
]
const limit = 100 * 1024 ** 2
const day = 86400000
let queue = Promise.resolve()

export function prune(dir = root, incoming = 0) {
  return cleanup(dir, incoming)
}
async function cleanup(dir, incoming) {
  await mkdir(dir, { recursive: true, mode: 0o700 })
  let used = incoming
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries.sort((a, b) => b.name.localeCompare(a.name))) {
    if (!entry.isDirectory() || !/^\d{13}-[a-f0-9-]{36}$/.test(entry.name))
      continue
    const path = join(dir, entry.name)
    const files = await readdir(path, { withFileTypes: true })
    if (
      files.some(
        (f) => !f.isFile() || ![...names, "index.html"].includes(f.name),
      )
    )
      continue
    const paths = files.map((f) => join(path, f.name))
    const sizes = await Promise.all(
      paths.map(async (f) => (await stat(f)).size),
    )
    const size = sizes.reduce((a, b) => a + b, 0)
    if (
      Date.now() - Number(entry.name.slice(0, 13)) >= day ||
      used + size > limit
    ) {
      for (const file of paths) await unlink(file)
      await rmdir(path)
    } else used += size
  }
}

export function capture(original, buffers, report) {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.CLICK_LAYER_DIAGNOSTICS !== "1"
  )
    return
  queue = queue
    .then(async () => {
      const inputs = [original, ...buffers]
      if (inputs.length !== 4 || inputs.some((b) => b.length > 12000000)) return
      const decode = (b) =>
        sharp(b, { limitInputPixels: 6000000, failOn: "warning" })
      for (const b of inputs) await decode(b).stats()
      const same = (b) =>
        b.readUInt32BE(16) === buffers[0].readUInt32BE(16) &&
        b.readUInt32BE(20) === buffers[0].readUInt32BE(20)
      if (buffers.every(same))
        inputs.push(
          await decode(buffers[0])
            .composite(buffers.slice(1).map((input) => ({ input })))
            .png()
            .toBuffer(),
        )
      const html =
        Buffer.from(`<!doctype html><meta charset=utf-8><meta http-equiv="Content-Security-Policy" content="default-src 'none';img-src 'self' file:;style-src 'unsafe-inline'">
    <style>figure{display:inline-block;width:28%;margin:1%}img{width:100%;background:repeating-conic-gradient(#ddd 0 25%,white 0 50%) 0/20px 20px}</style>
    ${[0, 4, 1, 2, 3]
      .filter((i) => inputs[i])
      .map(
        (i) =>
          `<figure>${names[i]}<img src="${names[i]}"></figure>${
            i === 4 ? "<br>" : ""
          }`,
      )
      .join("")}
    <pre>${JSON.stringify(report, null, 2).replaceAll("<", "&lt;")}</pre>`)
      const size = inputs.reduce((n, b) => n + b.length, html.length)
      if (size > limit) return
      await prune(root, size)
      const dir = join(root, Date.now() + "-" + randomUUID())
      await mkdir(dir, { mode: 0o700 })
      for (const [i, b] of inputs.entries())
        await writeFile(join(dir, names[i]), b, { mode: 0o600 })
      await writeFile(join(dir, "index.html"), html, { mode: 0o600 })
    })
    .catch(() => console.warn("레이어 진단 자료 저장 실패"))
  return queue
}
