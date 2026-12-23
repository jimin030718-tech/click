// Development CLI only. No user uploads, Gemini, layer calls or retries.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import sharp from "sharp"
import { fixture, memo } from "./fixture.mjs"
import { validatePlan } from "./livePlan.ts"
import { unwrapLayered } from "./typography.mjs"
import { artPrompt } from "./layeredArt.mjs"
import {
  createTransport,
  ensure,
  loadSettings,
  png,
  StudioError,
} from "./transport.mjs"

export function approvedPlan() {
  const draft = fixture()
  draft.imagePrompt =
    "One unbranded clear glass of fresh strawberry latte. A vivid crushed strawberry base feathers naturally into ivory milk. Condensation beads catch a broad grazing window light from camera left. Shoot at glass height with a portrait lens. Place the glass on pale blush stone, its soft shadow falling diagonally right. Warm cream seamless backdrop. Reserve a quiet luminous top and lower foreground for dark cherry ink. No props, garnish or extra servings."
  const { plan, typography } = unwrapLayered({
    ...draft,
    typography: draft.layers
      .filter((b) => b.role !== "photo")
      .map((b) => ({
        id: b.id,
        family: "sans-serif",
        align: "center",
        weight: b.role === "copy" ? 600 : 800,
        color: draft.ink,
      })),
  })
  const design = validatePlan(
    plan,
    new Map([["memo", memo]]),
    [],
    new Date().toISOString(),
  )
  ensure(design && !design.quality.errors.length, "기획 검증 실패")
  return { plan, typography, prompt: artPrompt(plan, false, typography) }
}

export async function runLab(config, root, send = fetch) {
  ensure(
    config.mode === "live" && config.fal && config.imageLimit === 1,
    "live 모드와 fal 키, 이미지 승인 1회가 필요합니다.",
  )
  const { plan, typography, prompt } = approvedPlan()
  mkdirSync(root, { recursive: true })
  const folder = mkdtempSync(join(root, "latte-"))
  const save = (name, data) => writeFileSync(join(folder, name), data)
  save("plan.json", JSON.stringify({ plan, typography, prompt }, null, 2))
  const usage = { llmCalls: 0, imageCalls: 0, layerCalls: 0 }
  const start = Date.now()
  try {
    const uri = await createTransport({ fal: config.fal }, send).image(
      prompt,
      null,
      usage,
      { fullCanvas: true },
    )
    const source = png(uri)
    save("source.png", source)
    const crop = await sharp(source)
      .resize(1500, 2100, { fit: "cover", position: "centre" })
      .png()
      .toBuffer()
    save("art.png", crop)
    // Text comes exclusively from the fixed, validated sample above.
    const labels = plan.layers
      .filter((b) => b.role !== "photo")
      .map(
        (b) =>
          `<text id="${b.id}" x="${b.x + b.w / 2}" y="${b.y + b.h / 2 + b.size * 0.34}" font-size="${b.size}" font-weight="${typography[b.id].weight}" fill="${plan.ink}">${b.text}</text>`,
      )
      .join("\n")
    const svg = (background = "") =>
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1500" height="2100" viewBox="0 0 600 840">${background}<g text-anchor="middle" font-family="Malgun Gothic, Noto Sans CJK KR, sans-serif">${labels}</g></svg>`
    save(
      "poster.svg",
      svg(
        `<image width="600" height="840" xlink:href="data:image/png;base64,${crop.toString("base64")}"/>`,
      ),
    )
    save(
      "poster.png",
      await sharp(crop)
        .composite([{ input: Buffer.from(svg()) }])
        .png()
        .toBuffer(),
    )
    usage.success = true
    return folder
  } finally {
    save(
      "usage.json",
      JSON.stringify(
        {
          ...usage,
          success: !!usage.success,
          elapsedMs: Date.now() - start,
          costUSD: usage.falCostUSD ?? null,
        },
        null,
        2,
      ),
    )
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    ensure(
      process.env.NODE_ENV === "development" &&
        process.argv.length === 3 &&
        process.argv[2] === "--approve-one-image",
      "개발 모드와 1회 실행 옵션을 확인하세요.",
    )
    console.log(await runLab(loadSettings(), ".tmp-poster-lab"))
  } catch (error) {
    console.error(
      error instanceof StudioError
        ? error.message
        : "기획, 이미지 처리 또는 저장 실패 · 출력 폴더를 확인하세요.",
    )
    process.exitCode = 1
  }
}
