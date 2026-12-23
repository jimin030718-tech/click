import { randomUUID } from "node:crypto"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import sharp from "sharp"
import {
  createTransport,
  ensure,
  loadSettings,
  png,
  StudioError,
} from "../transport.mjs"
import {
  createMaskPreview,
  createRectMask,
  mergeMaskedEdit,
} from "../maskedEdit.mjs"

const phase5 = ".tmp-press/phase5-20261223-014520-0b3edb4f"
const cases = [
  {
    id: "premium-latte-price",
    source: join(phase5, "B-premium", "source.png"),
    rectangle: { left: 0.05, top: 0.52, width: 0.31, height: 0.12 },
    prompt:
      "In the white editable mask area only, change the existing price from 6,500원 to 8,500원. Preserve the exact Korean characters, the original maroon price style, scale, baseline, spacing, and paper texture. Do not change the menu title, glass, product, or any pixels outside the mask. Add no other text.",
    expectedText: "8,500원",
    factNote: "Synthetic technical test; not a verified store price.",
  },
  {
    id: "brush-latte-title",
    source: join(phase5, "B-hand", "source.png"),
    rectangle: { left: 0.24, top: 0.1, width: 0.7, height: 0.235 },
    prompt:
      "In the white editable mask area only, replace the exact title 딸기라떼 with 생딸기라떼. Preserve the existing expressive brush-lettering character, stroke texture, maroon color, and overall position. Do not edit the drink glass, price, background, or anything outside the mask. This is a technical lettering test only; the ingredient claim is unverified and the result must not be used as a real advertisement. Add no other text.",
    expectedText: "생딸기라떼",
    factNote:
      "Synthetic technical test only; '생딸기' is not verified as an actual product ingredient.",
  },
  {
    id: "burger-price",
    source: join(phase5, "B-scale", "source.png"),
    rectangle: { left: 0.05, top: 0.85, width: 0.38, height: 0.12 },
    prompt:
      "In the white editable mask area only, change the existing price from 9,800원 to 10,800원. Preserve the exact Korean price lettering, cream color, bold weight, alignment, and dark stone texture. Do not change the burger, title, ingredients, or any pixels outside the mask. Add no other text.",
    expectedText: "10,800원",
    factNote: "Synthetic technical test; not a verified store price.",
  },
]

const dataUri = (buffer) =>
  "data:image/png;base64," + buffer.toString("base64")

function boxFor(width, height, rectangle) {
  return {
    x: Math.round(rectangle.left * width),
    y: Math.round(rectangle.top * height),
    width: Math.round(rectangle.width * width),
    height: Math.round(rectangle.height * height),
  }
}

async function prepareCases(selectedCases = cases) {
  const prepared = []
  for (const editCase of selectedCases) {
    const original = readFileSync(editCase.source)
    const [width, height] = [
      original.readUInt32BE(16),
      original.readUInt32BE(20),
    ]
    const mask = await createRectMask(
      width,
      height,
      boxFor(width, height, editCase.rectangle),
    )
    const originalUri = dataUri(original)
    const maskUri = dataUri(mask)
    const preview = await createMaskPreview(originalUri, maskUri)
    prepared.push({
      ...editCase,
      original,
      originalUri,
      mask,
      maskUri,
      preview,
      width,
      height,
    })
  }
  return prepared
}

export async function preparePhase6EditPreviews(root = ".tmp-press") {
  const prepared = await prepareCases()
  const timestamp = new Date().toISOString().replace(/[-:.TZ]/g, "")
  const folder = join(
    root,
    `phase6-mask-preflight-${timestamp}-${randomUUID().slice(0, 8)}`,
  )
  ensure(!existsSync(folder), "동일한 Phase 6 마스크 사전 검수 폴더가 있습니다.")
  mkdirSync(folder, { recursive: true })
  for (const editCase of prepared) {
    const caseFolder = join(folder, editCase.id)
    mkdirSync(caseFolder)
    writeFileSync(join(caseFolder, "original.png"), editCase.original)
    writeFileSync(join(caseFolder, "mask.png"), editCase.mask)
    writeFileSync(join(caseFolder, "mask-preview.png"), editCase.preview)
    writeFileSync(
      join(caseFolder, "preflight.json"),
      JSON.stringify(
        {
          id: editCase.id,
          expectedText: editCase.expectedText,
          factNote: editCase.factNote,
          maskBounds: boxFor(
            editCase.width,
            editCase.height,
            editCase.rectangle,
          ),
          imageDimensions: [editCase.width, editCase.height],
          apiCalls: 0,
          humanReviewRequired: true,
        },
        null,
        2,
      ),
    )
  }
  return folder
}

export async function runPhase6Edits(
  config,
  { send = fetch, root = ".tmp-press", caseIds } = {},
) {
  ensure(
    caseIds === undefined || Array.isArray(caseIds),
    "선택 편집 ID를 확인하세요.",
  )
  const selectedCases =
    caseIds === undefined
      ? cases
      : cases.filter(({ id }) => caseIds.includes(id))
  ensure(
    Array.isArray(selectedCases) &&
      selectedCases.length > 0 &&
      (caseIds === undefined ||
        (new Set(caseIds).size === caseIds.length &&
          selectedCases.length === caseIds.length)),
    "선택 편집 ID를 확인하세요.",
  )
  ensure(
    config.provider === "fal-openrouter" &&
      config.model === "google/gemini-helium" &&
      config.fal &&
      config.llmLimit === 0 &&
      config.imageLimit === selectedCases.length &&
      selectedCases.length <= cases.length &&
      config.layerLimit === 0,
    `선택 편집은 fal 이미지 ${selectedCases.length}회, Helium 0회, 레이어 분리 0회만 허용합니다.`,
  )

  const prepared = await prepareCases(selectedCases)

  const timestamp = new Date().toISOString().replace(/[-:.TZ]/g, "")
  const folder = join(
    root,
    `phase6-edits-${timestamp}-${randomUUID().slice(0, 8)}`,
  )
  ensure(!existsSync(folder), "동일한 Phase 6 편집 폴더가 있어 중복 실행을 차단했습니다.")
  mkdirSync(folder, { recursive: true })
  const save = (path, value) =>
    writeFileSync(
      join(folder, path),
      Buffer.isBuffer(value) ? value : JSON.stringify(value, null, 2),
    )
  const completed = []
  const allUsage = []
  let status = "failed"
  let failure

  try {
    const io = createTransport(config, send)
    for (const editCase of prepared) {
      const caseFolder = join(folder, editCase.id)
      mkdirSync(caseFolder)
      const saveCase = (name, value) =>
        writeFileSync(
          join(caseFolder, name),
          Buffer.isBuffer(value) ? value : JSON.stringify(value, null, 2),
        )
      const usage = { llmCalls: 0, imageCalls: 0, layerCalls: 0 }
      const started = Date.now()
      saveCase("original.png", editCase.original)
      saveCase("mask.png", editCase.mask)
      saveCase("mask-preview.png", editCase.preview)
      saveCase("prompt.txt", editCase.prompt)
      saveCase("case.json", {
        id: editCase.id,
        expectedText: editCase.expectedText,
        factNote: editCase.factNote,
        maskBounds: boxFor(
          editCase.width,
          editCase.height,
          editCase.rectangle,
        ),
        synthetic: true,
        sourceFile: editCase.source,
      })

      try {
        const modelOutput = png(
          await io.image(
            editCase.prompt,
            editCase.originalUri,
            usage,
            { fullCanvas: true, mask: editCase.maskUri },
          ),
        )
        saveCase("model-output.png", modelOutput)
        const outputWidth = modelOutput.readUInt32BE(16)
        const outputHeight = modelOutput.readUInt32BE(20)
        const ratioDifference = Math.abs(
          outputWidth / outputHeight -
            editCase.width / editCase.height,
        )
        ensure(
          ratioDifference <= 0.005,
          "fal 편집 결과 비율이 원본과 달라 원본을 유지합니다.",
        )
        const alignedOutput =
          outputWidth === editCase.width && outputHeight === editCase.height
            ? modelOutput
            : await sharp(modelOutput)
                .resize(editCase.width, editCase.height, { fit: "fill" })
                .png()
                .toBuffer()
        const result = await mergeMaskedEdit(
          editCase.originalUri,
          dataUri(alignedOutput),
          editCase.maskUri,
        )
        saveCase("edited.png", result.edited)
        saveCase("difference.png", result.difference)
        saveCase("validation.json", {
          status: "passed",
          expectedText: editCase.expectedText,
          factNote: editCase.factNote,
          humanTextReview: false,
          pixelValidation: result.validation,
          modelOutputDimensions: [outputWidth, outputHeight],
          alignedToOriginalDimensions:
            outputWidth !== editCase.width ||
            outputHeight !== editCase.height,
        })
        completed.push({ id: editCase.id, status: "success" })
      } catch (error) {
        saveCase("validation.json", {
          status: "failed",
          expectedText: editCase.expectedText,
          factNote: editCase.factNote,
          reason: error instanceof Error ? error.message : "검증 실패",
          originalPreserved: true,
        })
        completed.push({ id: editCase.id, status: "failed" })
        throw error
      } finally {
        const cost = Number.isFinite(usage.falCostUSD)
          ? usage.falCostUSD
          : null
        const record = {
          ...usage,
          provider: usage.imageProvider || "fal",
          model: usage.imageModel || "google/nano-banana-3/edit",
          elapsedMs: Date.now() - started,
          costUSD: cost,
          costStatus: cost === null
            ? usage.imageCalls
              ? "unconfirmed"
              : "no-call"
            : "provider-reported",
          automaticRetries: 0,
          layerCalls: 0,
        }
        saveCase("usage.json", record)
        allUsage.push(record)
      }
    }
    status = "success"
    return folder
  } catch (error) {
    failure = error instanceof Error ? error.message : "선택 편집 실패"
    throw error
  } finally {
    const costs = allUsage.map(({ costUSD }) => costUSD)
    const costsKnown = costs.every(
      (cost) => Number.isFinite(cost) && cost >= 0,
    )
    save("usage.json", {
      status,
      provider: "fal",
      model: "google/nano-banana-3/edit",
      llmCalls: 0,
      imageCalls: allUsage.reduce(
        (sum, usage) => sum + (usage.imageCalls || 0),
        0,
      ),
      layerCalls: 0,
      automaticRetries: 0,
      actualFalUSD: allUsage.length
        ? costsKnown
          ? costs.reduce((sum, cost) => sum + cost, 0)
          : null
        : null,
      costStatus: allUsage.length
        ? costsKnown
          ? "provider-reported"
          : "unconfirmed"
        : "no-call",
    })
    save("run-status.json", { status, completed, failure: failure || null })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv[2] === "--prepare-phase6-edit-masks") {
      ensure(
        process.argv.length === 3 && process.env.NODE_ENV === "development",
        "개발 모드에서 --prepare-phase6-edit-masks 옵션으로 실행하세요.",
      )
      console.log(await preparePhase6EditPreviews())
    } else {
      ensure(
        process.argv.length === 3 &&
          [
            "--approved-phase6-edits",
            "--approved-phase6-edits-remaining",
          ].includes(process.argv[2]) &&
          process.env.NODE_ENV === "development",
        "명시적 승인 후 개발 모드에서 --approved-phase6-edits 옵션으로 실행하세요.",
      )
      const config = loadSettings()
      ensure(config.mode === "live", "live 설정 필요")
      const caseIds =
        process.argv[2] === "--approved-phase6-edits-remaining"
          ? ["brush-latte-title", "burger-price"]
          : undefined
      console.log(await runPhase6Edits(config, { caseIds }))
    }
  } catch (error) {
    console.error(
      error instanceof StudioError ? error.message : "Phase 6 선택 편집 실패",
    )
    process.exitCode = 1
  }
}
