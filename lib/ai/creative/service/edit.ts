// 완성된 포스터의 분리와 글자 수정. ⚠️ 서버 코드에서만 import 하세요.
//
// 유료 호출은 submitSplit 과 submitText 안에서 각각 1번입니다. 나머지 검사와 저장은 무료입니다.
// 분리와 글자 검사 규칙은 Phase 9·10 의 함수를 그대로 씁니다.
//
// 저장 폴더(처음 생성한 포스터와 같은 곳)
//   part-이름.png, reveal-이름.png, layers.json   분리 결과
//   edit-작업번호.png, .json, -request.json       글자 수정 결과와 접수할 때의 배치
//   scene.json                                    편집 상태
import { posterParts, separatePoster, type SeparatedPart } from "../posterParts.mjs"
import {
  chooseBox, editable, ensureOnlyInside, inspectReveal, inspectText, parseScene, placeText, readScene, textInput,
  textPrompt, type Box, type EditBase, type TextEditImage, type TextId, type Verdict, type Wide,
} from "../textEdit.mjs"
import { imageRequest, separateRequest, StudioError } from "../transport.mjs"
import { QueueRejected, type createFalQueue } from "./falQueue"
import { InputError } from "./input"
import type { Job } from "./ledger"
import { CreativeJobError, type Reason } from "./service"
import { readAll, type CreativeStorage } from "./storage"

type StoredPart = Omit<SeparatedPart, "src">
export type Layers = {
  version: 1
  width: number
  height: number
  parts: StoredPart[]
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
}
type TextOrder = { part: unknown; value: unknown; scene: unknown }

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
  if (part !== "price" && part !== "title") throw new InputError("가격이나 상품명을 먼저 골라 주세요.")
  const sceneText = text(order.scene, 10_000)
  const base = await openBase(storage, project, layers, sceneText, true)
  return friendly(async () => {
    if (!layers.parts.some((item) => item.id === part))
      throw new InputError(`이 포스터에는 따로 나눈 ${editable[part].name}이 없어요.`)
    const scene = await readScene(base, part, sceneText)
    const checked = await inspectText(base, part, text(order.value, 60), scene)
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
      throw new InputError("글자를 숨긴 자리에 이전 글자가 남아 있지 않은지 먼저 확인해 주세요.")
    const { value, previous, ratio } = checked
    const request: StoredRequest = {
      id: part, value, previous, ratio, wide: wide && { box: wide.box, align: wide.align }, scene: sceneText,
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
  const states = parts.map(({ id, dx, dy, size, angle, opacity, visible, edit }: Record<string, unknown>) => ({
    id, dx, dy, size, angle, opacity, visible, edit,
  }))
  await storage.save(project, "scene.json", JSON.stringify({ version, parts: states }), { replace: true })
}

export function editSteps({
  queue,
  storage,
}: {
  queue: ReturnType<typeof createFalQueue>
  storage: CreativeStorage
}) {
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
      return send(separateRequest(uri(poster.data), posterParts(poster.copy, poster.logo)))
    },

    submitText:
      ({ base, request }: AgreedText) =>
      async (job: Job) => {
        const { id, value, previous, wide } = request
        const { model, body } = await free(async () => {
          const part = base.parts.find((item) => item.id === id)!
          const { image, ratio } = await textInput(part, wide ? Math.round(wide.box.w * base.layerWidth) : undefined)
          // 마무리할 때 같은 배치로 검사하도록 접수 내용을 먼저 저장합니다.
          await storage.save(job.project, `edit-${job.id}-request.json`, JSON.stringify(request), { replace: true })
          return imageRequest(textPrompt(id, value, previous, wide !== null), uri(image), {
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
      if (
        files.length !== posterParts(poster.copy, poster.logo).length ||
        pixels.some(([width, height]) => width * height > 6_000_000 || height < 1500) ||
        files.reduce((sum, file) => sum + file.length, 0) > 30_000_000
      )
        return "split"
      let parts: SeparatedPart[]
      let reveal: Awaited<ReturnType<typeof inspectReveal>>
      const base = { ...poster, layerWidth: 0, layerHeight: 0 }
      try {
        parts = await separatePoster(null, base, {}, () => {}, files)
        reveal = await inspectReveal({ ...base, parts })
      } catch {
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
        parts: parts.map(({ src: _src, ...part }) => part),
        reveal: Object.fromEntries(
          Object.entries(reveal).map(([id, { name, verdict, image }]) => [id, { name, verdict, image: Boolean(image) }]),
        ),
      }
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
      const edit: StoredEdit = {
        version: 1, id, value, previous, box: { x, y, w, h }, warnings: placed.result.warnings,
      }
      await storage.save(job.project, `edit-${job.id}.png`, placed.result.image, { replace: true })
      await storage.save(job.project, `edit-${job.id}.json`, JSON.stringify(edit), { replace: true })
    },
  }
}
