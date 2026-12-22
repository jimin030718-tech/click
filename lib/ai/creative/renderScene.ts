import type { Scene, Layer } from "./editorBridge"
const family = (l: Layer) =>
  l.style?.family === "serif"
    ? '"Noto Serif KR", serif'
    : "Pretendard, sans-serif"
export async function renderScene(scene: Scene, scale = 4) {
  const canvas = document.createElement("canvas")
  canvas.width = 600 * scale
  canvas.height = 840 * scale
  const c = canvas.getContext("2d")!
  c.scale(scale, scale)
  c.fillStyle = scene.paper
  c.fillRect(0, 0, 600, 840)
  const visible = scene.layers.filter((l) => l.visible)
  await Promise.all(
    visible
      .filter((l) => l.style)
      .map((l) =>
        document.fonts
          .load(l.style!.weight + " 32px " + family(l), l.text)
          .catch(() => []),
      ),
  )
  for (const l of visible) {
    c.globalAlpha = l.opacity
    const x = l.x * 600,
      y = l.y * 840,
      w = l.w * 600,
      h = l.h * 840
    if (l.src) {
      if (!/^data:image\/(png|jpeg|webp);base64,/.test(l.src))
        throw Error("이미지 형식을 확인하세요.")
      const img = new Image()
      img.src = l.src
      await img.decode()
      const factor = (l.cover ? Math.max : Math.min)(
        w / img.width,
        h / img.height,
      )
      const dw = img.width * factor,
        dh = img.height * factor
      c.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
    } else if (l.fill) {
      c.fillStyle = l.fill
      c.fillRect(x, y, w, h)
    } else if (l.style && l.size) {
      const { align, color, weight } = l.style
      c.fillStyle = color
      c.textAlign = align
      c.textBaseline = "middle"
      let size = l.size * 840
      for (; size >= 10; size--) {
        c.font = weight + " " + size + "px " + family(l)
        const lines = [""]
        for (const ch of l.text ?? "") {
          if (
            ch === "\n" ||
            c.measureText(lines[lines.length - 1] + ch).width > w
          )
            lines.push("")
          if (ch !== "\n") lines[lines.length - 1] += ch
        }
        if (lines.length * size * 1.23 > h) continue
        lines.forEach((line, i) =>
          c.fillText(
            line,
            x + (align === "left" ? 0 : align === "right" ? w : w / 2),
            y + h / 2 + (i - (lines.length - 1) / 2) * size * 1.23,
            w,
          ),
        )
        break
      }
      if (size < 10) throw Error("글자 영역을 더 크게 설정하세요.")
    }
  }
  return canvas
}

export function renderLayer(scene: Scene, layer: Layer, scale = 4) {
  return renderScene({ ...scene, paper: "transparent", layers: [layer] }, scale)
}

// Mock uses the known elements. Check their rendered registration before editing.
export async function verifySplit(scene: Scene) {
  const original = await renderScene(scene, 1)
  const composite = await renderScene({ ...scene, layers: [] }, 1)
  const context = composite.getContext("2d")!
  context.resetTransform()
  for (const layer of scene.layers) {
    if (layer.visible) context.drawImage(await renderLayer(scene, layer, 1), 0, 0)
  }
  const expected = original.getContext("2d")!.getImageData(0, 0, 600, 840).data
  const actual = context.getImageData(0, 0, 600, 840).data
  if (actual.some((value, i) => Math.abs(value - expected[i]) > 2))
    throw Error("재합성 결과가 달라 원본을 유지합니다.")
}
