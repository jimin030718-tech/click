"use client"
// EditorCanvas uses its final-template image slot handles for isolated PNGs.
// Only final-template hit testing is active. No source-photo slots are exposed.
import { useEffect, useRef, useState } from "react"
import { EditorCanvas } from "@/components/editor/EditorCanvas"
import type { DesignFlowState } from "@/components/create/useDesignFlow"
import type { Frame, Rect } from "./PosterCanvas"
import TextPanel, { TextReportView, type Edit, type TextReport } from "./TextPanel"
import type { Layer } from "./editorBridge"
import { applyMoves, canEdit, removePart } from "./objectLock"
import { duplicate, isCopy, labelFor, localChange, MAX_PARTS, offsetBy, pristine, reorder, sourceId } from "./objectTools"
import { sceneChange } from "./sceneChange"
import { editedFile, file } from "./studioClient"
import { inkContrast, inkShare, priceNotes, type PriceLook } from "./priceLook"
import s from "./poster.module.css"
import c from "./objectTools.module.css"

export type Part = Pick<Layer, "id" | "x" | "y" | "w" | "h" | "opacity" | "visible"> & {
  src: string
  name: string
  angle: number
  size: number
  dx: number
  dy: number
  locked?: boolean
  tint?: string
  // 적용한 글자 수정의 서버 번호
  edit?: string
}
export type Reveal = Record<
  string,
  { name: string; verdict: "clear" | "suspected" | "unknown"; image?: string }
>

export type MadeEdit = Edit & { part: string; report: TextReport }
/** 배포 화면(CreativeEditor)이 넘기는 서버 연결. 없으면 개발용 화면입니다. */
export type EditService = {
  originals: Part[]
  /** 마지막에 저장한 배치 */
  parts: Part[]
  reveal: Reveal
  /** 이미 만들어 둔 새 글자 */
  edits: MadeEdit[]
  stage: string
  left: number
  blocked: string
  check: (fields: Record<string, string>) => Promise<object>
  change: (fields: Record<string, string>) => Promise<MadeEdit>
  /** 새로고침 전에 접수한 글자 작업 */
  resume?: () => Promise<MadeEdit>
  save: (scene: string, leaving: boolean) => Promise<string | null>
}
const SAVE_DELAY = 5000
// 글자만 바뀐 배치에서 어떤 새 글자를 쓰는지
const editsOf = (parts: Part[]) => parts.map((p) => p.edit ?? "").join()
const ZOOM = { min: 50, max: 200, step: 25 }
const INKS = [
  ["검은색", "#000000"],
  ["흰색", "#ffffff"],
  ["빨간색", "#d3222a"],
  ["노란색", "#ffcc00"],
  ["파란색", "#1f4fbf"],
]

async function request(
  frame: Frame,
  action: string,
  fields: Record<string, string> = {},
) {
  const data = new FormData()
  for (const [key, value] of Object.entries({
    id: frame.id,
    mode: "live",
    memo: "객체 편집",
    consent: "yes",
    action,
    ...fields,
  }))
    data.set(key, value)
  const response = await fetch("/api/creative-preview", {
    method: "POST",
    body: data,
  })
  if (!response.ok) throw Error("연결을 확인해 주세요.")
  const event = JSON.parse((await response.text()).trim().split("\n").at(-1)!)
  if (event.error) throw Error(event.error)
  return event
}

async function loadImage(src: string) {
  const img = new Image()
  img.src = src
  await img.decode()
  return img
}

async function paint(parts: Part[], width: number, height: number, load = loadImage) {
  const c = document.createElement("canvas")
  c.width = width
  c.height = height
  const ctx = c.getContext("2d")!
  for (const p of parts.filter((p) => p.visible)) {
    const img = await load(p.src)
    ctx.save()
    ctx.translate(
      (p.x + p.w / 2 + p.dx / 100) * c.width,
      (p.y + p.h / 2 + p.dy / 100) * c.height,
    )
    ctx.rotate((p.angle * Math.PI) / 180)
    ctx.scale(
      p.size /
        100,
      p.size /
        100,
    )
    ctx.globalAlpha = p.opacity
    let layer: CanvasImageSource = img
    if (p.tint) {
      const tile = document.createElement("canvas")
      tile.width = img.naturalWidth
      tile.height = img.naturalHeight
      const ink = tile.getContext("2d")!
      ink.drawImage(img, 0, 0)
      ink.globalCompositeOperation = "source-in"
      ink.fillStyle = p.tint
      ink.fillRect(0, 0, tile.width, tile.height)
      layer = tile
    }
    ctx.drawImage(
      layer,
      (-p.w * c.width) / 2,
      (-p.h * c.height) / 2,
      p.w *
        c.width,
      p.h *
        c.height,
    )
    ctx.restore()
  }
  return c
}

/** 지금 배치에서 가격이 얼마나 크고 또렷한지 */
async function measurePrice(parts: Part[], frame: Frame, load: typeof loadImage): Promise<PriceLook> {
  const price = parts.find((p) => p.id === "price")!
  const pixels = (c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(0, 0, c.width, c.height)
  const width = 1000
  const height = Math.round((width * frame.height) / frame.width)
  const flat = { ...price, x: 0, y: 0, w: 1, h: 1, dx: 0, dy: 0, angle: 0, size: 100, opacity: 1 }
  const [alone, under, whole] = await Promise.all([
    paint([price], width, height, load),
    paint(parts.filter((p) => p !== price), width, height, load),
    paint([flat], 600, 200, load),
  ])
  const share = inkShare(pixels(whole))
  const contrast = inkContrast(pixels(alone), pixels(under))
  return share === null || contrast === null ? null : { width: share * price.w * price.size, contrast }
}

async function download(parts: Part[], frame: Frame) {
  const c = await paint(parts, frame.width, frame.height)
  const blob = await new Promise<Blob>((resolve, reject) =>
    c.toBlob(
      (b) => (b ? resolve(b) : reject(Error("PNG 변환 실패"))),
      "image/png",
    ),
  )
  saveBlob(blob, "CLICK-layers.png")
}

function saveBlob(blob: Blob, name: string) {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}

export default function ObjectCanvas({
  frame,
  close,
  replay,
  onRegion,
  service,
}: {
  frame: Frame
  close: () => void
  replay: boolean
  onRegion?: (price: string, rect: Rect) => void
  service?: EditService
}) {
  const [parts, set] = useState<Part[]>(service?.parts ?? []),
    [selected, select] = useState("product")
  const [undo, stack] = useState<Part[][]>([]),
    [compare, toggle] = useState(false)
  const [redo, forward] = useState<Part[][]>([])
  const [zoom, magnify] = useState(100)
  const [command, type] = useState(""),
    [commandNote, answer] = useState("")
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [consent, agree] = useState(false)
  const [notice, info] = useState("")
  const [instruction, write] = useState(""),
    [candidate, preview] = useState("")
  const [report, setReport] = useState<TextReport>(),
    [edit, setEdit] = useState<Edit>(),
    [reveal, setReveal] = useState<Reveal>(service?.reveal ?? {}),
    [showBefore, peek] = useState(false),
    [checked, check] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const savedKey = useRef<string | null | undefined>(undefined)
  // 휴대폰을 돌리는 등 포스터 크기가 바뀌면 다시 그려 선택 상자를 맞춥니다.
  const [, redraw] = useState(0)
  useEffect(() => {
    const observer = new ResizeObserver(() => redraw((n) => n + 1))
    observer.observe(root.current!)
    return () => observer.disconnect()
  }, [])
  // 저장되는 scene이 어느 시점의 화면인지 구분하는 작업 버전
  const version = useRef(0)
  const [proofread, setProofread] = useState(false),
    [saving, setSaving] = useState<"" | "wait" | "done" | "failed">("")
  // 저장할 최신 배치와 마지막으로 저장한 배치. 저장은 한 번에 하나씩 차례로 합니다.
  const current = useRef(parts),
    stored = useRef(parts),
    queue = useRef(Promise.resolve()),
    server = useRef(service)
  current.current = parts
  server.current = service
  // 글자만 바꿨으면 서버가 원본에 새 글자만 넣는다. 그 그림을 받아 캔버스에도 같은 모습을 보여 준다.
  const [merged, setMerged] = useState<{ edits: string; url: string }>()
  const textOnly = !!service && sceneChange(parts, service.originals) === "text"
  async function showMerged(list: Part[], key: string | null) {
    if (!key || !server.current || sceneChange(list, server.current.originals) !== "text" || merged?.edits === editsOf(list)) return
    try {
      const response = await fetch(editedFile(frame.id, key, "webp"))
      if (!response.ok) return
      const url = URL.createObjectURL(await response.blob())
      await loadImage(url)
      setMerged({ edits: editsOf(list), url })
    } catch {
      // 받지 못하면 조각 화면을 그대로 둔다. 저장한 그림에는 영향이 없다.
    }
  }
  useEffect(() => () => {
    if (merged) URL.revokeObjectURL(merged.url)
  }, [merged])
  const sceneOf = (list: Part[]) =>
    JSON.stringify({
      version: version.current,
      parts: list.map(({ id, dx, dy, size, angle, opacity, visible, edit, locked, tint }) => ({
        id,
        dx,
        dy,
        size,
        angle,
        opacity,
        visible,
        edit,
        locked,
        tint,
      })),
    })
  function store(leaving = false, needKey = false) {
    const run = async () => {
      const list = current.current
      if (!server.current || (list === stored.current && (!needKey || savedKey.current !== undefined))) return
      try {
        savedKey.current = await server.current.save(sceneOf(list), leaving)
        stored.current = list
        if (current.current === list) setSaving("done")
        if (!leaving) void showMerged(list, savedKey.current)
      } catch {
        setSaving("failed")
      }
    }
    // 화면을 떠날 때는 기다릴 수 없어 바로 보냅니다.
    return leaving ? run() : (queue.current = queue.current.then(run))
  }
  async function exportPoster() {
    if (!service || !proofread || locked) return
    wait(true)
    fail("")
    try {
      const original = pristine(parts, service.originals)
      if (!original) {
        await store(false, true)
        if (stored.current !== parts || !savedKey.current) throw Error()
      }
      // 결과 화면과 편집 화면에서 같은 고해상도 원본 또는 같은 버전의 서버 합성본을 받는다.
      const url = original ? file(frame.id, "poster.png") : editedFile(frame.id, savedKey.current!, "png")
      const response = await fetch(url, { cache: "no-store" })
      if (!response.ok || !response.headers.get("Content-Type")?.startsWith("image/png")) throw Error()
      saveBlob(await response.blob(), "CLICK-poster.png")
    } catch {
      fail("현재 배치의 PNG를 받지 못했어요. 저장 상태와 연결을 확인해 주세요.")
    } finally {
      wait(false)
    }
  }
  const keep = useRef(store)
  keep.current = store
  useEffect(() => {
    if (!server.current) return
    if (parts === stored.current) {
      // 다시 열었을 때는 그림 번호를 아직 모르므로 같은 배치를 한 번 저장해 받는다.
      if (textOnly && savedKey.current === undefined) keep.current(false, true)
      return
    }
    setSaving("wait")
    const timer = setTimeout(() => keep.current(), textOnly ? 0 : SAVE_DELAY)
    return () => clearTimeout(timer)
  }, [parts]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!server.current) return
    const leave = () => {
      if (document.visibilityState === "hidden") keep.current(true)
    }
    document.addEventListener("visibilitychange", leave)
    return () => document.removeEventListener("visibilitychange", leave)
  }, [])
  function propose(made: MadeEdit) {
    if (!current.current.some(p => p.id === made.part && p.visible && !p.locked)) {
      info("수정 결과를 보관했어요. 해당 조각을 표시하고 잠금을 푼 뒤 만들어 둔 결과에서 확인하세요.")
      return
    }
    select(made.part)
    preview(made.src)
    setEdit(made)
    setReport(made.report)
  }
  const resumed = useRef(false)
  useEffect(() => {
    const resume = server.current?.resume
    if (!resume || resumed.current) return
    resumed.current = true
    wait(true)
    resume()
      .then(propose)
      .catch((e) => fail(e instanceof Error ? e.message : "새 글자를 확인하지 못했어요."))
      .finally(() => wait(false))
  }, [])
  function choose(id: string) {
    if (
      id !==
      selected
    ) {
      write("")
      agree(false)
      type("")
      answer("")
      select(id)
    }
  }
  const active = parts.find((p) => p.id === selected)
  const index = active ? parts.indexOf(active) : -1
  // 옮기거나 숨기거나 지워서 뒤가 드러난 객체 중 검사를 통과하지 못한 것
  const exposed = Object.entries(reveal).filter(([id, item]) => {
    if (item.verdict === "clear") return false
    const p = parts.find((part) => part.id === id)
    return (
      !p ||
      !p.visible ||
      p.dx !== 0 ||
      p.dy !== 0 ||
      p.angle % 360 !== 0 ||
      p.size < 100 ||
      p.opacity < 1
    )
  })
  const locked = busy || !!candidate || compare
  // 서버가 원본과 비교해 정한 앞뒤 순서. 저장한 배치는 사용자가 누를 때만 바꿉니다.
  const rank = (p: Part) => service?.originals.findIndex((item) => item.id === sourceId(p.id)) ?? 0
  const ordered = [...parts].sort((a, b) => rank(a) - rank(b))
  const outOfOrder = ordered.some((p, i) => p !== parts[i])
  // 슬라이더와 색 고르기는 끄는 동안 여러 번 바뀐다. 한 번 끈 것을 되돌리기 한 칸으로 묶는다.
  const sliding = useRef("")
  function slide(name: string, values: Partial<Part>) {
    const key = selected + name
    if (sliding.current !== key) {
      patch(values)
      sliding.current = key
      return
    }
    version.current++
    set(parts.map((p) => (p === active ? { ...p, ...values } : p)))
  }
  const slideEnd = {
    onPointerUp: () => (sliding.current = ""),
    onKeyUp: () => (sliding.current = ""),
    onBlur: () => (sliding.current = ""),
  }
  function remember() {
    sliding.current = ""
    version.current++
    setProofread(false)
    forward([])
    stack((list) => [...list.slice(-29), parts])
  }
  function commit(next: Part[]) {
    if (parts === next) return
    remember()
    set(next)
  }
  function restore(next: Part[]) {
    sliding.current = ""
    version.current++
    setProofread(false)
    set(next)
    if (!next.some(p => p.id === selected)) choose(next.at(-1)?.id ?? "background")
  }
  function back() {
    if (locked || !undo.length) return
    forward([...redo, parts])
    stack(undo.slice(0, -1))
    restore(undo.at(-1)!)
  }
  function again() {
    if (locked || !redo.length) return
    stack([...undo, parts])
    forward(redo.slice(0, -1))
    restore(redo.at(-1)!)
  }
  function remove() {
    if (!canEdit(active) || locked) return
    commit(removePart(parts, active))
    choose("background")
  }
  function copyPart() {
    if (!active || locked) return
    const item = duplicate(parts, active)
    if (!item) return
    commit([...parts.slice(0, index + 1), item, ...parts.slice(index + 1)])
    choose(item.id)
  }
  function runCommand() {
    if (!canEdit(active) || locked) return
    const change = localChange(active, command, frame)
    if (!change) {
      answer("이해하지 못했어요. “위로 20”, “10% 크게”, “15도 회전”, “빨간색으로”처럼 한 가지씩 적어 주세요.")
      return
    }
    patch(change)
    type("")
    answer("바꿨어요.")
  }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (locked || e.defaultPrevented || e.isComposing ||
          (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable]"))) return
      if (e.ctrlKey || e.metaKey) {
        const key = e.key.toLowerCase()
        if (key === "z" || key === "y") {
          e.preventDefault()
          if (key === "y" || e.shiftKey) again()
          else back()
        }
        return
      }
      if (!canEdit(active) || !active.visible || e.altKey) return
      if (e.key === "Delete") {
        e.preventDefault()
        remove()
        return
      }
      const step = e.shiftKey ? 10 : 1
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0
      if (!dx && !dy) return
      e.preventDefault()
      patch(offsetBy(active, dx, dy, frame))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })
  function patch(values: Partial<Part>) {
    commit(
      parts.map((p) =>
        p ===
        active
          ? { ...p, ...values }
          : p,
      ),
    )
  }
  function settle() {
    preview("")
    setReport(undefined)
    setEdit(undefined)
    peek(false)
    check(false)
  }
  async function run() {
    if ((!consent && !replay) || locked) return
    wait(true)
    fail("")
    agree(false)
    try {
      if (!parts.length) {
        const result = await request(
          frame,
          "split",
          replay ? { mode: "review", consent: "" } : {},
        )
        set(result.parts)
        setReveal(result.reveal || {})
        if (result.reused)
          info("저장한 분리 결과를 재검증했습니다. 추가 호출 0회")
      } else
        preview(
          (await request(frame, "object", { part: selected, instruction }))
            .candidate,
        )
    } catch (e) {
      fail(
        e instanceof
          Error
          ? e.message
          : "원본을 유지했습니다.",
      )
    } finally {
      wait(false)
    }
  }
  const display = parts.map((p) =>
    p ===
      active &&
    candidate &&
    !showBefore
      ? { ...p, src: candidate, ...edit?.box }
      : p,
  )
  const whole = textOnly && !candidate && merged?.edits === editsOf(parts) ? merged.url : ""
  const flow: Partial<DesignFlowState> = {
    canvasPosterRef: root,
    editorTab: "logo",
    aiPhotoJobs: [],
    selectedFinalLogo:
      !locked && canEdit(active) && active.visible
        ? selected
        : null,
    setSelectedFinalLogo: (id) => {
      if (
        !locked &&
        typeof id ===
          "string"
      )
        choose(id)
    },
    captureUndoSnapshot: remember,
    finalLogoTransforms: Object.fromEntries(
      parts.map((p) => [p.id, { x: p.dx, y: p.dy, size: p.size }]),
    ),
    setFinalLogoTransforms: (update) => {
      set((list) => {
        const current = Object.fromEntries(
          list.map((p) => [p.id, { x: p.dx, y: p.dy, size: p.size }]),
        )
        const next =
          typeof update ===
          "function"
            ? update(current)
            : update
        return applyMoves(list, next)
      })
    },
    preview: (
      <div
        data-template-id="creative"
        style={{ position: "absolute", inset: 0, overflow: "hidden" }}
      >
        {compare ||
        !parts.length ? (
          <img src={frame.url} alt="최초 포스터" style={{ width: "100%" }} />
        ) : (
          <>
          {whole && (
            <img
              src={whole}
              alt="새 글자를 넣은 포스터"
              draggable={false}
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
            />
          )}
          {display
            .filter((p) => p.visible)
            .map((p) => (
              <img
                key={p.id}
                alt={p.name}
                src={p.src}
                draggable={false}
                onError={() => {
                  if (service) fail("그림 조각을 불러오지 못했어요. 새로고침해 주세요.")
                }}
                data-logo-slot={
                  p.id ===
                  "background"
                    ? undefined
                    : p.id
                }
                style={{
                  position: "absolute",
                  left: (p.x + p.dx / 100) * 100 + "%",
                  top: (p.y + p.dy / 100) * 100 + "%",
                  width: p.w * 100 + "%",
                  height: p.h * 100 + "%",
                  // 합성본을 보여 주는 동안에도 조각은 투명하게 남아, 끌기 시작하면 바로 조각 화면이 된다.
                  opacity: whole ? 0 : p.opacity,
                  transform:
                    "rotate(" + p.angle + "deg) scale(" + p.size / 100 + ")",
                  // 옮길 수 없는 조각 위에서는 손가락으로 화면을 밀 수 있어야 한다.
                  touchAction: canEdit(p) ? "none" : "auto",
                  pointerEvents: locked ? "none" : "auto",
                  cursor: canEdit(p) ? "move" : "default",
                  // 저장한 PNG처럼 그림 모양 그대로 한 색을 입힌다. 원래 그림은 상자 밖으로 밀어 감춘다.
                  ...(p.tint && {
                    backgroundColor: p.tint,
                    objectFit: "none" as const,
                    objectPosition: "-9999px 0",
                    maskImage: "url(" + JSON.stringify(p.src) + ")",
                    maskSize: "100% 100%",
                    maskRepeat: "no-repeat",
                  }),
                }}
              />
            ))}
          </>
        )}
      </div>
    ),
  }
  // 옮기거나 크기를 바꾸거나 새 글자를 넣을 때마다 잠시 뒤 다시 잽니다. 받은 그림은 다시 내려받지 않습니다.
  const [priceNote, setPriceNote] = useState<string[]>([])
  const images = useRef(new Map<string, Promise<HTMLImageElement>>())
  const shown = useRef(display)
  shown.current = display
  const measurable = !!service
  useEffect(() => {
    if (!measurable) return
    let stopped = false
    const load = (src: string) => {
      const found = images.current.get(src) ?? loadImage(src)
      images.current.set(src, found)
      found.catch(() => images.current.delete(src))
      return found
    }
    const timer = setTimeout(async () => {
      const list = shown.current
      const price = list.find((p) => p.id === "price")
      const notes = price?.visible ? priceNotes(await measurePrice(list, frame, load).catch(() => null)) : []
      if (!stopped) setPriceNote(notes)
    }, 500)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [measurable, parts, candidate, showBefore, edit, frame.width, frame.height]) // eslint-disable-line react-hooks/exhaustive-deps
  type Entry = NonNullable<DesignFlowState["final"]>
  const template: Pick<Entry["template"], "canvas" | "imageSlots"> = {
    canvas: { x: 0, y: 0, width: frame.width, height: frame.height },
    imageSlots: [],
  }
  flow.final = ({ template } as Entry)
  return (
    <>
      <header className={s.bar + " " + c.bar}>
        <button
          disabled={busy}
          onClick={async () => {
            if (service) {
              wait(true)
              await store()
              wait(false)
              if (
                stored.current === current.current ||
                window.confirm("마지막 변경을 저장하지 못했어요. 그래도 나갈까요?")
              )
                close()
              return
            }
            if (
              !undo.length ||
              window.confirm(
                "객체 편집을 닫으면 변경 사항이 사라집니다. 원본으로 돌아갈까요?",
              )
            )
              close()
          }}
        >
          {service ? "← 결과로" : "← 원본 보기"}
        </button>
        <div>
          <button disabled={!undo.length || locked} onClick={back}>
            되돌리기
          </button>
          <button disabled={!redo.length || locked} onClick={again}>
            다시 실행
          </button>
          <button
            disabled={!parts.length || busy}
            onClick={() => toggle(!compare)}
          >
            {compare ? "편집 보기" : "원본 비교"}
          </button>
        </div>
      </header>
      <div className={s.work}>
        <div
          className={s.canvas}
          style={{ padding: 0, position: "relative", top: 0 }}
        >
          <div className={c.stage}>
            <div
              ref={root}
              className={c.paper}
              style={{
                width: `calc(min(100%, 51vh) * ${zoom / 100})`,
                aspectRatio: frame.width + "/" + frame.height,
              }}
            >
              <EditorCanvas flow={flow as DesignFlowState} />
            </div>
          </div>
          <div className={c.zoom} role="group" aria-label="화면 크기">
            <button
              aria-label="작게 보기"
              disabled={zoom <= ZOOM.min}
              onClick={() => magnify(Math.max(ZOOM.min, zoom - ZOOM.step))}
            >
              −
            </button>
            <button aria-label={`화면 크기 ${zoom}%, 누르면 100%`} onClick={() => magnify(100)}>
              {zoom}%
            </button>
            <button
              aria-label="크게 보기"
              disabled={zoom >= ZOOM.max}
              onClick={() => magnify(Math.min(ZOOM.max, zoom + ZOOM.step))}
            >
              +
            </button>
          </div>
        </div>
        <section className={s.panel}>
          <h1>{service ? "포스터 편집" : parts.length ? "객체 편집" : "객체 분리"}</h1>
          {service && (
            <p className={s.help} role="status">
              {saving === "wait"
                ? "바꾼 내용을 곧 저장해요."
                : saving === "done"
                  ? "바꾼 내용을 저장했어요."
                  : saving === "failed"
                    ? "저장하지 못했어요. "
                    : "바꾼 내용은 자동으로 저장돼요."}
              {saving === "failed" && (
                <button onClick={() => store()}>다시 저장</button>
              )}
            </p>
          )}
          {!!parts.length && (
            <>
              <div className={s.tools9}>
                {parts.map((p) => (
                  <button
                    key={p.id}
                    disabled={locked}
                    aria-pressed={p === active}
                    onClick={() => choose(p.id)}
                  >
                    {labelFor(p)}
                    {!p.visible && " · 숨김"}
                    {p.locked && " · 잠금"}
                  </button>
                ))}
              </div>
              {active && selected !== "background" && (
                <fieldset disabled={locked}>
                  <p className={s.help}>
                    {active.locked
                      ? "잠근 조각이에요. 옮기거나 바꾸거나 지우려면 먼저 잠금을 풀어 주세요."
                      : isCopy(selected)
                        ? "복사본이에요. 원래 조각은 그대로 있어요."
                        : !reveal[selected] || reveal[selected].verdict === "clear"
                      ? "뺀 자리에서 흔적이나 구멍을 찾지 못했어요. 드래그해 보세요."
                      : reveal[selected].verdict === "suspected"
                        ? "옮기거나 숨기면 뺀 자리에 흔적이나 구멍이 보일 수 있어요."
                        : "뺀 자리를 자동으로 확인하지 못했어요. 옮긴 뒤 직접 확인해 주세요."}
                  </p>
                  <div className={c.tools}>
                    <button
                      aria-pressed={!!active.locked}
                      onClick={() => patch({ locked: active.locked ? undefined : true })}
                    >
                      {active.locked ? "잠금 풀기" : "잠그기"}
                    </button>
                    <button disabled={active.locked} onClick={() => patch({ visible: !active.visible })}>
                      {active.visible ? "숨김" : "표시"}
                    </button>
                    <button disabled={active.locked || parts.length >= MAX_PARTS} onClick={copyPart}>
                      복제
                    </button>
                    <button className={c.danger} disabled={active.locked} onClick={remove}>
                      삭제
                    </button>
                    <button
                      disabled={active.locked || index <= 1}
                      onClick={() => commit(reorder(parts, active, -1))}
                    >
                      뒤로
                    </button>
                    <button
                      disabled={active.locked || index === parts.length - 1}
                      onClick={() => commit(reorder(parts, active, 1))}
                    >
                      앞으로
                    </button>
                    <button
                      disabled={active.locked || index === parts.length - 1}
                      onClick={() => commit(reorder(parts, active, parts.length))}
                    >
                      맨 앞으로
                    </button>
                    <button disabled={active.locked} onClick={() => patch({ angle: active.angle + 15 })}>
                      15° 회전
                    </button>
                  </div>
                  <fieldset disabled={active.locked} className={c.adjust}>
                    <label>
                      크기 {active.size}%{" "}
                      <input
                        type="range"
                        min="50"
                        max="180"
                        value={active.size}
                        onChange={(e) => slide("size", { size: +e.target.value })}
                        {...slideEnd}
                      />
                    </label>
                    <label>
                      투명도{" "}
                      <input
                        type="range"
                        value={100 - active.opacity * 100}
                        onChange={(e) => slide("opacity", { opacity: 1 - +e.target.value / 100 })}
                        {...slideEnd}
                      />
                    </label>
                    <div className={c.inks} role="group" aria-label="색 바꾸기">
                      <span>색</span>
                      {INKS.map(([name, value]) => (
                        <button
                          key={value}
                          aria-label={name}
                          title={name}
                          aria-pressed={active.tint === value}
                          className={c.ink}
                          style={{ backgroundColor: value }}
                          onClick={() => patch({ tint: value })}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="다른 색 고르기"
                        value={active.tint ?? "#000000"}
                        onChange={(e) => slide("tint", { tint: e.target.value })}
                        {...slideEnd}
                      />
                      <button disabled={!active.tint} onClick={() => patch({ tint: undefined })}>
                        원래 색
                      </button>
                    </div>
                    {!["price", "title", "condition"].includes(sourceId(selected)) && (
                      <p className={s.help}>색을 고르면 그림 전체가 한 가지 색으로 칠해져요.</p>
                    )}
                    <form
                      className={c.command}
                      onSubmit={(e) => {
                        e.preventDefault()
                        runCommand()
                      }}
                    >
                      <input
                        aria-label="말로 바꾸기"
                        value={command}
                        maxLength={40}
                        placeholder="예) 위로 20, 10% 크게"
                        onChange={(e) => {
                          type(e.target.value)
                          answer("")
                        }}
                      />
                      <button disabled={!command.trim()}>바꾸기</button>
                    </form>
                    {commandNote && (
                      <p className={s.help} role="status">
                        {commandNote}
                      </p>
                    )}
                  </fieldset>
                </fieldset>
              )}
              {service && outOfOrder && (
                <div className={s.widen}>
                  <p className={s.help}>
                    조각의 앞뒤 순서가 원본과 달라요. 순서만 원본처럼 맞추고 위치, 크기, 새 글자는 그대로 둘 수 있어요.
                  </p>
                  <button className={s.secondary} disabled={locked} onClick={() => commit(ordered)}>
                    앞뒤 순서를 원본처럼
                  </button>
                </div>
              )}
              {exposed.map(([id, item]) => (
                <div key={id} className={s.warning} role="status">
                  <b>{item.name} 자리를 확인해 주세요.</b>{" "}
                  {item.verdict === "suspected"
                    ? "뺀 자리에 이전 흔적이나 구멍이 있을 수 있어요. 제자리로 되돌리거나 그대로 써도 되는지 확인하세요."
                    : "자동으로 판단하지 못했어요. 저장하기 전에 직접 확인하세요."}
                  {item.image && (
                    <img
                      className={s.proof}
                      src={item.image}
                      alt={item.name + " 뺀 자리"}
                    />
                  )}
                </div>
              ))}
              {!compare && priceNote.length > 0 && (
                <div className={s.warning} role="status">
                  <b>{priceNote[0]}</b>
                  {priceNote.slice(1).map((note) => (
                    <div key={note}>{note}</div>
                  ))}
                </div>
              )}
              {!locked && !service && (
                <button
                  className={s.secondary}
                  onClick={() =>
                    download(parts, frame).catch(() =>
                      fail("PNG 저장 실패 · 이미지를 확인하세요."),
                    )
                  }
                >
                  편집 PNG 저장
                </button>
              )}
            </>
          )}
          {candidate ? (
            <>
              <p className={s.help}>
                {service
                  ? "포스터에 새 글자를 넣어 봤어요. 글자와 주변이 자연스러운지 확인해 주세요."
                  : "문구와 가격, 경계와 잔상을 직접 대조하세요."}
              </p>
              {report && <TextReportView report={report} simple={!!service} />}
              <button
                className={s.secondary}
                aria-pressed={showBefore}
                disabled={compare}
                onClick={() => peek(!showBefore)}
              >
                {showBefore ? "수정 후 보기" : "수정 전 보기"}
              </button>
              {report && (
                <label className={s.agree}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => check(e.target.checked)}
                  />
                  {service
                    ? `바뀐 ${selected === "price" ? "가격" : "상품명"}을 직접 확인했어요.`
                    : `새 글자가 “${report.value}”와 같은지 눈으로 확인했습니다.`}
                </label>
              )}
              <button
                className={s.primary}
                disabled={compare || showBefore || (!!report && !checked)}
                onClick={() => {
                  patch({
                    src: candidate,
                    ...(edit && { ...edit.box, edit: edit.key }),
                  })
                  setProofread(false)
                  settle()
                  write("")
                }}
              >
                확인하고 적용
              </button>
              <button disabled={compare} onClick={settle}>
                취소
              </button>
            </>
          ) : active && (active.id === "price" || active.id === "title") ? (
            active.visible && (
              <>
              {service && !locked && !active.locked && (active.edit || service.edits.some((made) => made.part === active.id)) && (
                <div className={s.tools9} role="group" aria-label="만들어 둔 글자">
                  {active.edit && (
                    <button
                      onClick={() => {
                        const { src, x, y, w, h } = service.originals.find((p) => p.id === active.id)!
                        patch({ src, x, y, w, h, edit: undefined })
                        setProofread(false)
                      }}
                    >
                      원래 글자로
                    </button>
                  )}
                  {service.edits
                    .filter((made) => made.part === active.id && made.key !== active.edit)
                    .map((made) => (
                      <button key={made.key} onClick={() => propose(made)}>
                        만들어 둔 “{made.report.value}” 보기
                      </button>
                    ))}
                </div>
              )}
              <TextPanel
                key={active.id}
                id={active.id}
                locked={locked || !!active.locked}
                replay={replay}
                service={service}
                send={async (action, fields) => {
                  if (service && action === "textCheck") {
                    const slot = { name: "", used: false, ready: !server.current!.blocked }
                    const check = await service.check(fields)
                    return { check: { ...check, saved: false, objectSlot: slot, regionSlot: slot } }
                  }
                  if (service) {
                    const made = await service.change(fields)
                    return { edit: { key: made.key, src: made.src, ...made.box }, report: made.report }
                  }
                  return request(frame, action, {
                    ...fields,
                    ...(replay ? { mode: "review", consent: "" } : {}),
                  })
                }}
                scene={() => sceneOf(parts)}
                onBusy={wait}
                onError={fail}
                onResult={(result, proof) => {
                  preview(result.src)
                  setEdit(result)
                  setReport(proof)
                }}
                onRegion={(price, rect) => {
                  if (
                    !undo.length ||
                    window.confirm(
                      "영역 수정은 원본 포스터에서 진행합니다. 지금까지의 객체 편집은 사라집니다. 이동할까요?",
                    )
                  )
                    onRegion?.(price, rect)
                }}
              />
              </>
            )
          ) : (
            !service &&
            (!parts.length ||
              (!replay &&
                active?.visible &&
                !active.locked &&
                !isCopy(selected) &&
                !["product", "logo"].includes(selected))) && (
              <fieldset disabled={locked}>
                {!!parts.length && (
                  <textarea
                    className={s.text}
                    value={instruction}
                    onChange={(e) => write(e.target.value)}
                    placeholder="선택한 객체를 어떻게 바꿀까요?"
                    maxLength={400}
                  />
                )}
                {!replay && (
                  <label className={s.agree}>
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => agree(e.target.checked)}
                    />
                    fal에 이미지와 요청 전송, 로컬 저장 및 유료{" "}
                    {parts.length ? "수정" : "분리"} 1회에 동의합니다.
                  </label>
                )}
                <button
                  className={s.primary}
                  disabled={
                    (!replay && !consent) ||
                    (!!parts.length && !instruction.trim())
                  }
                  onClick={run}
                >
                  {busy
                    ? "처리 중"
                    : parts.length
                      ? "선택 객체 재생성"
                      : replay
                        ? "저장한 분리 결과 재검증"
                        : "분리 시작"}
                </button>
              </fieldset>
            )
          )}
          {service && busy && service.stage && (
            <div role="status" className={s.busy}>
              <span>
                {service.stage}
                <br />
                보통 1분 안에 끝나요. 화면을 닫아도 1시간 안에 돌아오면 이어서 볼 수 있어요.
              </span>
            </div>
          )}
          {service && !candidate && (
            <div className={s.finish}>
              <label className={s.agree}>
                <input
                  type="checkbox"
                  disabled={locked}
                  checked={proofread}
                  onChange={(e) => setProofread(e.target.checked)}
                />
                상품명과 가격을 직접 확인했어요.
              </label>
              <button
                className={s.primary}
                disabled={locked || !proofread}
                onClick={exportPoster}
              >
                PNG 저장
              </button>
              <button
                className={s.secondary}
                disabled={locked}
                onClick={() => {
                  commit(service.originals)
                  choose("product")
                  setProofread(false)
                }}
              >
                처음 상태로 되돌리기
              </button>
            </div>
          )}
          {notice && <p className={s.help}>{notice}</p>}
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
        </section>
      </div>
    </>
  )
}
