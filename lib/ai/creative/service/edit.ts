// 완성된 포스터의 분리와 글자 수정. ⚠️ 서버 코드에서만 import 하세요.
//
// 유료 호출은 submitSplit 과 submitText 안에서 각각 1번입니다. 나머지 검사와 저장은 무료입니다.
// 분리와 글자 검사 규칙은 Phase 9·10 의 함수를 그대로 씁니다.
//
// 저장 폴더(처음 생성한 포스터와 같은 곳)
//   part-이름.png, reveal-이름.png, layers.json   분리 결과
//   edit-작업번호.png, .json, -request.json       글자 수정 결과와 접수할 때의 배치
//   scene.json                                    편집 상태
//   edited.json                                   편집본 미리보기와, 어떤 편집 상태의 그림인지
import { createHash } from "node:crypto"
import sharp from "sharp"
import { posterParts, separatePoster, type SeparatedPart } from "../posterParts.mjs"
import {
  chooseBox, editable, ensureOnlyInside, inspectReveal, inspectText, parseScene, placeText, readScene, textInput,
  styleRequest, textPrompt, type Box, type EditBase, type TextEditImage, type TextId, type Verdict, type Wide,
} from "../textEdit.mjs"
import { sceneChange } from "../sceneChange"
import { placePart, renderScene } from "../textProof.mjs"
import { imageRequest, separateRequest, StudioError } from "../transport.mjs"
import { QueueRejected, type createFalQueue } from "./falQueue"
import { InputError } from "./input"
import { arrangeLikePoster } from "./layerOrder"
import type { Job } from "./ledger"
import { CreativeJobError, type Reason } from "./service"
import { readAll, type CreativeStorage } from "./storage"

type StoredPart = Omit<SeparatedPart, "src">
export type Layers = {
  version: 1
  width: number
  height: number
  /** 뒤에서 앞으로 놓이는 순서 */
  parts: StoredPart[]
  /** 원본과 비교해 순서를 정했는지. 예전에 나눈 포스터에는 없음 */
  ordered?: true
  /** 객체를 뺀 자리의 검사 결과. image 면 reveal-이름.png 가 있음 */
  reveal: Record<string, { name: string; verdict: Verdict; image: boolean }>
}
export type StoredEdit = {
  version: 1
  id: TextId
  value: string
  previous: string | null
  box: Box
  warnings: string[]
}
type StoredRequest = {
  id: TextId
  value: string
  previous: string | null
  ratio: number
  wide: Pick<Wide, "box" | "align"> | null
  scene: string
  prompt: string
}
type TextOrder = { part: unknown; value: unknown; scene: unknown; redraw?: unknown }

const uri = (bytes: Buffer) => "data:image/png;base64," + bytes.toString("base64")
const text = (value: unknown, limit: number) => (typeof value === "string" ? value.slice(0, limit) : "")

/** 기존 검사 함수의 안내를 사용자에게 보여 줄 수 있는 말로 바꿉니다. */
async function friendly<T>(run: () => Promise<T> | T): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof StudioError) throw new InputError(error.message.replace(/객체/g, "글자"))
    throw error
  }
}

async function readJson<T>(storage: CreativeStorage, project: string, name: string) {
  const bytes = await readAll(storage, project, name)
  return bytes && (JSON.parse(bytes.toString("utf8")) as T)
}
export const readLayers = (storage: CreativeStorage, project: string) =>
  readJson<Layers>(storage, project, "layers.json")
export const readEdit = (storage: CreativeStorage, project: string, id: string) =>
  readJson<StoredEdit>(storage, project, `edit-${id}.json`)
export const readSavedScene = (storage: CreativeStorage, project: string) =>
  readJson<{ version: number; parts: unknown[] }>(storage, project, "scene.json")

async function need(storage: CreativeStorage, project: string, name: string) {
  const bytes = await readAll(storage, project, name)
  if (!bytes) throw new Error("saved file missing")
  return bytes
}

/** 화면이 보낸 배치에 실제로 쓰인 글자 수정 번호 */
function usedEdits(scene: string) {
  try {
    const parts: { edit?: unknown }[] = JSON.parse(scene).parts
    return [...new Set(parts.map((part) => part.edit))].filter(
      (id): id is string => typeof id === "string" && /^\d{1,18}$/.test(id),
    )
  } catch {
    return [] // 잘못된 배치는 readScene 이 안내합니다.
  }
}

/** 저장한 분리 결과를 기존 검사 함수가 쓰는 모양으로 되살립니다. */
async function openBase(storage: CreativeStorage, project: string, layers: Layers, scene: string, poster: boolean) {
  const [meta, data, sources, edits] = await Promise.all([
    readJson<{ copy: string }>(storage, project, "project.json"),
    poster ? need(storage, project, "poster.png") : undefined,
    Promise.all(layers.parts.map((part) => need(storage, project, `part-${part.id}.png`))),
    Promise.all(
      usedEdits(scene).map(async (id): Promise<[string, TextEditImage] | null> => {
        const edit = await readEdit(storage, project, id)
        return edit && [id, { id: edit.id, ...edit.box, src: uri(await need(storage, project, `edit-${id}.png`)) }]
      }),
    ),
  ])
  return {
    data,
    copy: meta?.copy ?? "",
    layerWidth: layers.width,
    layerHeight: layers.height,
    parts: layers.parts.map((part, i) => ({ ...part, src: uri(sources[i]) })),
    edits: Object.fromEntries(edits.filter((item) => item !== null)),
  } satisfies EditBase
}

/** 유료 호출 전 무료 검사. 저장하거나 예약하지 않습니다. */
export async function checkText(storage: CreativeStorage, project: string, layers: Layers, order: TextOrder) {
  const part = order.part
  if (part !== "price" && part !== "title" &&
    !((part === "product" || part === "companion" || part === "decoration") && styleRequest(order.value)))
    throw new InputError("가격이나 상품명을 골라 주세요. 상품과 장식은 스타일만 바꿀 수 있어요.")
  if (typeof order.value !== "string" || order.value.length > 80)
    throw new InputError("수정할 내용을 80자 이내로 적어 주세요.")
  const sceneText = text(order.scene, 10_000)
  const base = await openBase(storage, project, layers, sceneText, true)
  return friendly(async () => {
    if (!layers.parts.some((item) => item.id === part)) {
      const label = part === "price" || part === "title" ? editable[part].name : "그림"
      throw new InputError(`이 포스터에는 따로 나눈 ${label}이 없어요.`)
    }
    const scene = await readScene(base, part, sceneText)
    const selected = JSON.parse(sceneText).parts.find((state: { id: string }) => state.id === part)
    if (selected.locked) throw new InputError("잠금을 풀고 수정해 주세요.")
    if (selected.edit && styleRequest(order.value))
      throw new InputError("스타일은 처음 분리한 그림에서 바꿔요. 원래 그림을 선택한 뒤 요청해 주세요.")
    // "글자가 잘못 그려졌어요"를 고른 경우에만 지금 문구 그대로 다시 만듭니다. 문구는 서버에 저장된 값으로 정합니다.
    const redraw = order.redraw === "yes"
    if (redraw && part !== "price" && part !== "title")
      throw new InputError("가격과 상품명만 같은 문구로 다시 만들 수 있어요.")
    const typed = text(order.value, 80)
    const applied = redraw && selected.edit ? await readEdit(storage, project, selected.edit) : null
    const now = applied && !styleRequest(applied.value) ? applied.value : ""
    const checked = await inspectText(base, part, redraw ? now : typed, scene, { redraw })
    if (redraw && typed.trim() && typed.replace(/\s/g, "") !== checked.value.replace(/\s/g, ""))
      throw new InputError("같은 문구로 다시 만들 때는 문구를 바꿀 수 없어요.")
    return { part: part as TextId, base, sceneText, checked }
  })
}
export type CheckedText = Awaited<ReturnType<typeof checkText>>

/** 검사 결과에 사용자가 고른 상자와 확인을 반영해 접수할 내용을 정합니다. */
export function agreeText(
  { part, base, sceneText, checked }: CheckedText,
  answer: { fit: unknown; agreed: unknown; ghostConfirmed: unknown },
) {
  return friendly(() => {
    const wide = chooseBox(checked, text(answer.fit, 10), text(answer.agreed, 500))
    if (checked.ghost.verdict !== "clear" && answer.ghostConfirmed !== "yes")
      throw new InputError("숨긴 자리에 이전 글자나 그림이 남아 있지 않은지 먼저 확인해 주세요.")
    const { value, previous, ratio, redraw } = checked
    const request: StoredRequest = {
      id: part, value, previous, ratio, wide: wide && { box: wide.box, align: wide.align }, scene: sceneText,
      prompt: textPrompt(part, value, previous, wide !== null, redraw),
    }
    return { base, request }
  })
}
export type AgreedText = Awaited<ReturnType<typeof agreeText>>

/** 편집 상태를 검사한 뒤 필요한 값만 골라 저장합니다. */
export async function saveScene(storage: CreativeStorage, project: string, layers: Layers, body: string) {
  const edits = await Promise.all(
    usedEdits(body).map(async (id) => [id, await readEdit(storage, project, id)] as const),
  )
  const known = Object.fromEntries(edits.flatMap(([id, edit]) => (edit ? [[id, { id: edit.id }]] : [])))
  await friendly(() => parseScene({ parts: layers.parts, edits: known }, body))
  const { version, parts } = JSON.parse(body)
  const states = parts.map(({ id, dx, dy, size, angle, opacity, visible, edit, locked, tint }: Record<string, unknown>) => ({
    id, dx, dy, size, angle, opacity, visible, edit, locked, tint,
  }))
  await storage.save(project, "scene.json", JSON.stringify({ version, parts: states }), { replace: true })
}

/**
 * 예전에 나눈 포스터의 조각 순서를 한 번만 원본과 비교해 정합니다. 무료이고 조각 그림과 편집 상태는 바꾸지 않습니다.
 * 이미 정했으면 받은 그대로 돌려줍니다.
 */
export async function settleOrder(storage: CreativeStorage, project: string, layers: Layers): Promise<Layers> {
  if (layers.ordered) return layers
  const [poster, sources] = await Promise.all([
    need(storage, project, "poster.png"),
    Promise.all(layers.parts.map((part) => need(storage, project, `part-${part.id}.png`))),
  ])
  const parts = await arrangeLikePoster(
    poster,
    layers.parts.map((part, i) => ({ ...part, src: uri(sources[i]) })),
    layers.width,
    layers.height,
  )
  const settled: Layers = { ...layers, parts: parts.map(({ src: _src, ...part }) => part), ordered: true }
  await storage.save(project, "layers.json", JSON.stringify(settled), { replace: true })
  return settled
}

type SceneState = Pick<StoredPart, "id" | "dx" | "dy" | "size" | "angle" | "opacity" | "visible"> & { edit?: string; locked?: boolean; tint?: string }
// 그리는 방법을 바꾸면 올립니다. 저장해 둔 미리보기를 다시 만듭니다.
const RENDER_VERSION = 2

/** 저장한 편집본. 편집하지 않았거나 처음 상태로 되돌렸으면 null, 확인하지 못하면 오류입니다. */
export async function openEdited(storage: CreativeStorage, project: string) {
  const scene = (await readSavedScene(storage, project)) as { version: number; parts: SceneState[] } | null
  if (!scene) return null
  const layers = await readLayers(storage, project)
  if (!layers) throw new Error("saved file missing")
  const change = sceneChange(scene.parts, layers.parts)
  if (change === "none") return null
  // 잠금은 그림을 바꾸지 않으므로 번호에도 넣지 않습니다.
  const look = scene.parts.map(({ locked: _locked, ...part }) => part)
  const key = createHash("sha256").update(JSON.stringify([RENDER_VERSION, change, look])).digest("hex").slice(0, 16)
  return { key, scene, layers, textOnly: change === "text" }
}
export type Edited = NonNullable<Awaited<ReturnType<typeof openEdited>>>

/** 편집본을 그립니다. 글자만 바꿨으면 원본 포스터에 새 글자만 넣고, 그 밖에는 조각을 모두 합칩니다. */
export async function renderEdited(storage: CreativeStorage, project: string, { scene, layers, textOnly }: Edited) {
  const text = JSON.stringify(scene)
  const base = await openBase(storage, project, layers, text, textOnly)
  const parts = parseScene(base, text).parts as (SeparatedPart & { edit?: string })[]
  if (!textOnly) return (await renderScene(parts, layers.width, layers.height)).image
  const changed = new Set(scene.parts.filter((part) => part.edit !== undefined).map((part) => part.id))
  return textOnPoster(base.data!, layers, base.parts, parts.filter((part) => changed.has(part.id)))
}

/**
 * 분리한 조각은 원본과 조금 다르므로, 이전 글자가 있던 자리에만 쓰고 나머지는 원본 픽셀을 그대로 둡니다.
 * originals: 분리 직후의 모든 조각, letters: 새 글자(저장한 상자 위치)
 */
async function textOnPoster(poster: Buffer, layers: Layers, originals: SeparatedPart[], letters: SeparatedPart[]) {
  const { data: out, info } = await sharp(poster).toColourspace("srgb").ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = info
  // 조각의 상자 비율에 맞춰 포스터 크기로 놓습니다.
  const place = async (part: SeparatedPart) => {
    const image = await sharp(Buffer.from(part.src.slice(part.src.indexOf(",") + 1), "base64"))
      .resize(Math.max(1, Math.round(part.w * width)), Math.max(1, Math.round(part.h * height)), { fit: "fill" })
      .png().toBuffer()
    return placePart({ ...part, src: uri(image) }, width, height)
  }
  const isChanged = (part: SeparatedPart) => letters.some((letter) => letter.id === part.id)

  // 바꾼 글자를 모두 뺀 합성본. 둘 다 바꿨을 때 서로의 이전 글자가 다시 나타나지 않습니다.
  const rest = await renderScene(originals.filter((part) => !isChanged(part)), layers.width, layers.height)
  const under = await sharp(rest.image).resize(width, height, { fit: "fill" }).ensureAlpha().raw().toBuffer()
  for (const old of originals.filter(isChanged)) {
    const placed = await place(old)
    if (!placed) continue
    // 이전 글자의 알파를 조금 넓히고 부드럽게 한 가림판
    const alpha = Buffer.alloc(width * height)
    const { box, data } = placed
    for (let y = 0; y < box.height; y++)
      for (let x = 0; x < box.width; x++)
        alpha[(box.y + y) * width + box.x + x] = data[(y * box.width + x) * 4 + 3]
    const soft = await sharp(alpha, { raw: { width, height, channels: 1 } })
      .blur(Math.max(0.3, width / 160)).extractChannel(0).raw().toBuffer()
    for (let i = 0; i < soft.length; i++)
      if (soft[i]) over(out, i * 4, under, i * 4, Math.min(255, soft[i] * 8) / 255)
  }
  for (const letter of letters) {
    const placed = await place(letter)
    if (!placed) continue
    const { box, data } = placed
    for (let y = 0; y < box.height; y++)
      for (let x = 0; x < box.width; x++)
        over(out, ((box.y + y) * width + box.x + x) * 4, data, (y * box.width + x) * 4, 1)
  }
  return sharp(out, { raw: { width, height, channels: 4 } }).png().toBuffer()
}

/** 한 픽셀을 덮습니다. 덮을 것이 없으면 원래 값을 건드리지 않습니다. */
function over(out: Buffer, i: number, top: Buffer, j: number, strength: number) {
  const a = (top[j + 3] / 255) * strength
  if (!a) return
  for (let c = 0; c < 3; c++) out[i + c] = Math.round(top[j + c] * a + out[i + c] * (1 - a))
}

/** 편집본 미리보기. 같은 편집 상태로 만들어 둔 것이 있으면 다시 그리지 않습니다. fresh: 새로 저장했는지 */
export async function previewEdited(storage: CreativeStorage, project: string, edited: Edited) {
  const saved = await readJson<{ key: string; webp: string }>(storage, project, "edited.json").catch(() => null)
  if (saved?.key === edited.key) return { image: Buffer.from(saved.webp, "base64"), fresh: false }
  const image = await posterPreview(await renderEdited(storage, project, edited))
  // 그림과 번호를 한 파일에 담아, 다른 편집 상태의 그림이 섞이지 않게 합니다.
  await storage.save(
    project, "edited.json", JSON.stringify({ version: 1, key: edited.key, webp: image.toString("base64") }), { replace: true },
  )
  return { image, fresh: true }
}

export const posterPreview = (poster: Buffer) =>
  sharp(poster).resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 86 }).toBuffer()

export function editSteps({
  queue,
  storage,
  audit = false,
}: {
  queue: ReturnType<typeof createFalQueue>
  storage: CreativeStorage
  audit?: boolean
}) {
  // 로컬 개발 기록 전용. 전송 URL이나 사용자 인증 정보는 보관하지 않는다.
  const record = async (job: Job, file: string, value: unknown) => {
    if (!audit) return
    const data = Buffer.isBuffer(value) ? value : JSON.stringify(value, null, 2)
    await storage.save(job.project, `${job.kind}-${job.id}-${file}`, data, { replace: true })
  }
  // 여기까지 오기 전의 실패는 비용이 없습니다. 접수 응답을 못 받으면 비용을 모릅니다.
  async function send(request: Parameters<typeof queue.submit>[0]) {
    try {
      // 원본 포스터는 7MB 안팎이라 보내는 시간을 넉넉히 둡니다.
      return { providerId: await queue.submit(request, 60_000), planUsd: 0 }
    } catch (error) {
      if (error instanceof QueueRejected) throw new CreativeJobError(0, "provider")
      throw new CreativeJobError(null, "unclear")
    }
  }
  async function free<T>(run: () => Promise<T>) {
    try {
      return await run()
    } catch {
      throw new CreativeJobError(0, "storage")
    }
  }
  const openPoster = async (project: string) => {
    const [data, meta] = await Promise.all([
      need(storage, project, "poster.png"),
      readJson<{ copy: string; logo?: boolean }>(storage, project, "project.json"),
    ])
    return { data, copy: meta?.copy ?? "", logo: meta?.logo === true }
  }

  return {
    async submitSplit(job: Job) {
      const poster = await free(() => openPoster(job.project))
      const layers = posterParts(poster.copy, poster.logo)
      const request = separateRequest(uri(poster.data), layers)
      await free(() => record(job, "request.json", {
        model: request.model, layers,
        sourceSha256: createHash("sha256").update(poster.data).digest("hex"),
        originalSize: [poster.data.readUInt32BE(16), poster.data.readUInt32BE(20)],
      }))
      return send(request)
    },

    submitText:
      ({ base, request }: AgreedText) =>
      async (job: Job) => {
        const { id, prompt, wide } = request
        const { model, body } = await free(async () => {
          const part = base.parts.find((item) => item.id === id)!
          const { image, ratio } = await textInput(part, wide ? Math.round(wide.box.w * base.layerWidth) : undefined)
          // 마무리할 때 같은 배치로 검사하도록 접수 내용을 먼저 저장합니다.
          await storage.save(job.project, `edit-${job.id}-request.json`, JSON.stringify(request), { replace: true })
          return imageRequest(prompt, uri(image), {
            transparent: true,
            aspectRatio: ratio,
            thinkingLevel: "medium",
          })
        })
        // 그림을 응답 안에 담으면 fal 이 6분만 보관하므로 주소로 받습니다.
        return send({ model, body: { ...body, sync_mode: false } })
      },

    async storeLayers(job: Job, files: Buffer[]): Promise<Reason | undefined> {
      const poster = await openPoster(job.project)
      const pixels = files.map((file) => [file.readUInt32BE(16), file.readUInt32BE(20)])
      const diagnostics: Record<string, unknown> = { pixels }
      if (
        files.length !== posterParts(poster.copy, poster.logo).length ||
        pixels.some(([width, height]) => width * height > 6_000_000 || height < 1500) ||
        files.reduce((sum, file) => sum + file.length, 0) > 30_000_000
      ) {
        await record(job, "report.json", { ...diagnostics, error: "조각 개수·크기·용량 불일치" })
        return "split"
      }
      if (audit) {
        // registerPoster는 알파를 정리하면서 배열의 내용을 교체한다. 원본 응답부터 보존한다.
        for (const [i, raw] of files.entries()) await record(job, `${i}.png`, raw)
      }
      let parts: SeparatedPart[]
      let reveal: Awaited<ReturnType<typeof inspectReveal>>
      const base = { ...poster, layerWidth: 0, layerHeight: 0 }
      try {
        parts = await separatePoster(null, base, diagnostics, () => {}, files)
        // 순서를 못 정해도 받은 순서로 쓸 수 있으므로 비용이 든 결과를 버리지 않습니다.
        parts = await arrangeLikePoster(poster.data, parts, base.layerWidth, base.layerHeight).catch(() => parts)
        reveal = await inspectReveal({ ...base, parts })
      } catch (error) {
        const reason = error instanceof Error &&
          /^(재합성 차이|크기 불일치|배경 투명|전경 알파 오류|필수 객체|중복 객체)/.test(error.message)
          ? error.message : "분리 검사 실패"
        await record(job, "report.json", { ...diagnostics, error: reason })
        return "split" // 재합성이 원본과 다르거나 투명도가 맞지 않음
      }
      const png = (value: string) => Buffer.from(value.slice(value.indexOf(",") + 1), "base64")
      const replace = { replace: true }
      await Promise.all([
        ...parts.map((part) => storage.save(job.project, `part-${part.id}.png`, png(part.src), replace)),
        ...Object.entries(reveal).flatMap(([id, { image }]) =>
          image ? [storage.save(job.project, `reveal-${id}.png`, png(image), replace)] : [],
        ),
      ])
      const layers: Layers = {
        version: 1,
        width: base.layerWidth,
        height: base.layerHeight,
        ordered: true,
        parts: parts.map(({ src: _src, ...part }) => part),
        reveal: Object.fromEntries(
          Object.entries(reveal).map(([id, { name, verdict, image }]) => [id, { name, verdict, image: Boolean(image) }]),
        ),
      }
      await record(job, "report.json", {
        ...diagnostics,
        order: layers.parts,
        reveal: Object.fromEntries(Object.entries(reveal).map(([id, { image: _image, ...metrics }]) => [id, metrics])),
      })
      // 이 파일이 있으면 분리가 끝난 것이므로 마지막에 저장합니다.
      await storage.save(job.project, "layers.json", JSON.stringify(layers), replace)
    },

    async storeText(job: Job, [raw, ...others]: Buffer[]): Promise<Reason | undefined> {
      const [layers, request] = await Promise.all([
        readLayers(storage, job.project),
        readJson<StoredRequest>(storage, job.project, `edit-${job.id}-request.json`),
      ])
      if (!layers || !request || !raw || others.length) return "text"
      const { id, value, previous, ratio, wide } = request
      await record(job, "model.png", raw)
      const base = await openBase(storage, job.project, layers, request.scene, false)
      let placed: Awaited<ReturnType<typeof placeText>>
      try {
        const scene = await readScene(base, id, request.scene)
        placed = await placeText({ raw, base, id, scene, ratio, wide })
        ensureOnlyInside(placed.difference)
      } catch {
        return "text" // 배경이 남았거나, 잘렸거나, 비율이 다르거나, 자리 밖이 바뀜
      }
      const { x, y, w, h } = placed.edit
      const { changedOutside, changedInside } = placed.difference
      await record(job, "report.json", {
        id, value, previous, changedOutside, changedInside, area: placed.area, warnings: placed.result.warnings,
      })
      const edit: StoredEdit = {
        version: 1, id, value, previous, box: { x, y, w, h }, warnings: placed.result.warnings,
      }
      await storage.save(job.project, `edit-${job.id}.png`, placed.result.image, { replace: true })
      await storage.save(job.project, `edit-${job.id}.json`, JSON.stringify(edit), { replace: true })
    },
  }
}
