import { mkdirSync, writeFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import sharp from "sharp"
import { publish, position } from "./compose.mjs"
import { hybrid } from "./studies.mjs"
import { runLab } from "../posterLab.mjs"
import {
  createTransport,
  loadSettings,
  ensure,
  png,
  StudioError,
} from "../transport.mjs"
import { validShape } from "../livePlan.ts"
import { unsupportedClaims } from "../facts.mjs"
import { studies, copy, schema, instructions, imageBrief } from "./brief.mjs"
export async function experiment(mode, style, config, root, send = fetch, campaign) {
  ensure(
    ["A", "B", "C"].includes(mode) &&
      Object.hasOwn(studies, style) &&
      (mode !== "A" || style === "premium"),
    "모드 또는 방향 오류",
  )
  ensure(!campaign || mode === "B", "사용자 캠페인 입력은 MODE B에서만 지원합니다.")
  ensure(
    config.fal &&
      config.imageLimit === 1 &&
      (mode !== "C" ||
        (config.provider === "fal-openrouter" &&
          config.model === "google/gemini-helium" &&
          config.llmLimit === 1)),
    "서버 설정과 1회 한도를 확인하세요.",
  )
  const folder = join(root, mode + "-" + style)
  mkdirSync(root, { recursive: true })
  ensure(!existsSync(folder), "기존 실험 폴더가 있어 재호출을 차단했습니다.")
  mkdirSync(folder)
  const save = (name, value) =>
    writeFileSync(
      join(folder, name),
      Buffer.isBuffer(value) ? value : JSON.stringify(value, null, 2),
    )
  if (mode === "A") return runLab(config, folder, send)
  const usage = {
    mode,
    style,
    llmCalls: 0,
    imageCalls: 0,
    layerCalls: 0,
  }
  const start = Date.now()
  const io = createTransport(config, send)
  try {
    const recordedCopy = campaign
      ? {
          title: campaign.product,
          price: campaign.price,
          displayCopy: campaign.displayCopy,
        }
      : copy
    let plan = {
      copy: recordedCopy,
      direction: campaign ? campaign.direction : studies[style],
    }
    if (mode === "C") {
      const system = instructions(style)
      const facts = { product: copy.title, price: copy.price, launch: copy.badge }
      const creativeCopy = { note: copy.note }
      save("planning.json", { system, facts, creativeCopy, schema })
      plan = await io.plan(
        system,
        JSON.stringify({ facts, creativeCopy }),
        schema,
        usage,
      )
      save("proposal.json", plan)
      ensure(validShape(plan, schema), "기획 스키마 오류")
      ensure(
        plan.facts.product === facts.product &&
          plan.facts.price === facts.price &&
          plan.facts.launch === facts.launch,
        "확인된 상품 사실이 변경되었습니다.",
      )
      const direction = [
        plan.concept,
        plan.relation,
        plan.viewingDistance,
        plan.graphic,
        plan.shot,
      ].join("\n")
      ensure(
        unsupportedClaims(direction, new Map(Object.entries(copy))).length ===
          0,
        "사실 근거가 없는 연출 지시를 제거하거나 사용자 확인을 받으세요.",
      )
      for (const id of Object.keys(copy)) {
        const b = plan[id]
        ensure(
          /^#[a-f0-9]{6}$/i.test(b.color) &&
            b.size >= 16 &&
            b.size <= 110 &&
            b.x >= 0 &&
            b.x <= 600 &&
            b.y >= 0 &&
            b.y <= 840 &&
            Math.abs(b.angle) <= 10 &&
            (!b.split ||
              (id === "title" &&
                b.split > 0 &&
                b.split < [...copy[id]].length)) &&
            b.leading >= 100 &&
            b.leading <= 150 &&
            b.tracking >= -3 &&
            b.tracking <= 8 &&
            !(id === "price" && (b.angle || b.vertical || b.radius || b.split)) &&
            typeof b.vertical === "boolean" &&
            b.radius >= 0 &&
            b.radius <= 500 &&
            b.stroke >= 0 &&
            b.stroke <= 4 &&
            b.shadow >= 0 &&
            b.shadow <= 4 &&
            (!b.outline || /^#[a-f0-9]{6}$/i.test(b.outline)) &&
            b.runs.every(
              (r, index, runs) =>
                r.from >= 0 &&
                r.to > r.from &&
                r.to <= copy[id].length &&
                (index === 0 || r.from >= runs[index - 1].to) &&
                r.size >= 10 &&
                r.size <= 300 &&
                r.sx >= 0.45 &&
                r.sx <= 2 &&
                r.sy >= 0.45 &&
                r.sy <= 2 &&
                Math.abs(r.angle) <= 10 &&
                /^#[a-f0-9]{6}$/i.test(r.color),
            ) &&
            (!b.runs.length || id !== "price"),
          "타이포그래피 기획 범위 오류",
        )
      }
      const originalPlan = plan
      let placed
      try {
        placed = position(hybrid(plan).layers, [])
      } catch (error) {
        if (
          error instanceof Error &&
          /^(No safe position|Missing glyph|Unknown font|Invalid type parameters|Invalid glyph|Invalid color|Invalid outline|Arc overflow|Unsafe line break|Copy mismatch)/.test(
            error.message,
          )
        )
          throw new StudioError(
            "글리프 배치 사전 검증 실패 · 안전 여백, 겹침 또는 서체를 확인하세요. 이미지 호출은 하지 않았습니다.",
          )
        throw error
      }
      plan = {
        ...plan,
        ...Object.fromEntries(
          placed.map(({ id, x, y, size }) => [id, { ...plan[id], x, y, size }]),
        ),
      }
      save("preflight.json", {
        status: "passed",
        method: "OpenType glyph bounds",
        proposed: Object.fromEntries(
          Object.keys(copy).map((id) => [id, originalPlan[id]]),
        ),
        placed: placed.map(({ id, text, font, x, y, size, box }) => ({
          id,
          text,
          font,
          x,
          y,
          size,
          box,
        })),
      })
    }
    const prompt = imageBrief(mode, style, plan, campaign)
    save("plan.json", {
      mode,
      style,
      plan,
      ...(campaign ? { campaign } : {}),
      copy: recordedCopy,
      prompt,
      editable: mode !== "B",
      warning:
        mode === "B"
          ? "합성 문자 편집 불가 · 한글 및 가격 검수 필수"
          : undefined,
    })
    const source = png(
      await io.image(prompt, null, usage, { fullCanvas: true }),
    )
    save("source.png", source)
    const art = await sharp(source)
      .resize(1500, 2100, { fit: "cover", position: "centre" })
      .png()
      .toBuffer()
    save("art.png", art)
    if (mode === "B") save("poster.png", art)
    if (mode === "C") {
      try {
        await publish(join(folder, "art.png"), hybrid(plan), join(folder, "auto"))
      } catch (error) {
        if (error instanceof Error && /^No safe position:/.test(error.message))
          throw new StudioError(
            "상품 위치와 글리프 충돌 · 생성 이미지를 보관했으며 추가 호출은 하지 않았습니다.",
          )
        throw error
      }
    }
    usage.success = true
    return folder
  } finally {
    const calls = usage.llmCalls + usage.imageCalls + usage.layerCalls
    const costValues = [
      ...(usage.llmCalls ? [usage.falLlmCostUSD] : []),
      ...(usage.imageCalls ? [usage.falCostUSD] : []),
      ...(usage.layerCalls ? [usage.layerCostUSD] : []),
    ]
    const costsKnown = costValues.every(
      (cost) => Number.isFinite(cost) && cost >= 0,
    )
    save("usage.json", {
      ...usage,
      status: usage.success ? "success" : "failed",
      elapsedMs: Date.now() - start,
      falCallCount: calls,
      actualFalUSD: calls
        ? costsKnown
          ? costValues.reduce((a, b) => a + b, 0)
          : null
        : 0,
      falCostStatus: calls
        ? costsKnown
          ? "provider-reported"
          : "unconfirmed"
        : "no-call",
    })
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const [mode, style, flag] = process.argv.slice(2)
    ensure(
      process.argv.length === 5 &&
        flag === (mode === "C" ? "--one-plan-one-image" : "--one-image") &&
        process.env.NODE_ENV === "development",
      "실험별 1회 실행 옵션 필요",
    )
    const config = loadSettings()
    ensure(config.mode === "live", "live 설정 필요")
    console.log(await experiment(mode, style, config, ".tmp-press"))
  } catch (e) {
    console.error(
      e instanceof StudioError ? e.message : "실험 저장 또는 처리 실패",
    )
    process.exitCode = 1
  }
}
