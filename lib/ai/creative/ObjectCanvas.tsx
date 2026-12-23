"use client"
// EditorCanvas uses its final-template image slot handles for isolated PNGs.
// Only final-template hit testing is active. No source-photo slots are exposed.
import { useRef, useState } from "react"
import { EditorCanvas } from "@/components/editor/EditorCanvas"
import type { DesignFlowState } from "@/components/create/useDesignFlow"
import type { Frame, Rect } from "./PosterCanvas"
import TextPanel, { TextReportView, type Edit, type TextReport } from "./TextPanel"
import type { Layer } from "./editorBridge"
import s from "./poster.module.css"

type Part = Pick<Layer, "id" | "x" | "y" | "w" | "h" | "opacity" | "visible"> & {
  src: string
  name: string
  angle: number
  size: number
  dx: number
  dy: number
  // 적용한 글자 수정의 서버 번호
  edit?: string
}
type Reveal = Record<
  string,
  { name: string; verdict: "clear" | "suspected" | "unknown"; image?: string }
>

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

async function download(parts: Part[], frame: Frame) {
  const c = document.createElement("canvas")
  c.width = frame.width
  c.height = frame.height
  const ctx = c.getContext("2d")!
  for (const p of parts.filter((p) => p.visible)) {
    const img = new Image()
    img.src = p.src
    await img.decode()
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
    ctx.drawImage(
      img,
      (-p.w * c.width) / 2,
      (-p.h * c.height) / 2,
      p.w *
        c.width,
      p.h *
        c.height,
    )
    ctx.restore()
  }
  const a = document.createElement("a")
  const blob = await new Promise<Blob>((resolve, reject) =>
    c.toBlob(
      (b) => (b ? resolve(b) : reject(Error("PNG 변환 실패"))),
      "image/png",
    ),
  )
  a.href = URL.createObjectURL(blob)
  a.download = "CLICK-layers.png"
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
}: {
  frame: Frame
  close: () => void
  replay: boolean
  onRegion: (price: string, rect: Rect) => void
}) {
  const [parts, set] = useState<Part[]>([]),
    [selected, select] = useState("product")
  const [undo, stack] = useState<Part[][]>([]),
    [compare, toggle] = useState(false)
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [consent, agree] = useState(false)
  const [notice, info] = useState("")
  const [instruction, write] = useState(""),
    [candidate, preview] = useState("")
  const [report, setReport] = useState<TextReport>(),
    [edit, setEdit] = useState<Edit>(),
    [reveal, setReveal] = useState<Reveal>({}),
    [showBefore, peek] = useState(false),
    [checked, check] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  // 저장되는 scene이 어느 시점의 화면인지 구분하는 작업 버전
  const version = useRef(0)
  function choose(id: string) {
    if (
      id !==
      selected
    ) {
      write("")
      agree(false)
      select(id)
    }
  }
  const active = parts.find(
    (p) =>
      p.id ===
      selected,
  )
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
  function remember() {
    version.current++
    stack((list) => [...list.slice(-29), parts])
  }
  function commit(next: Part[]) {
    remember()
    set(next)
  }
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
  const flow: Partial<DesignFlowState> = {
    canvasPosterRef: root,
    editorTab: "logo",
    aiPhotoJobs: [],
    selectedFinalLogo:
      !locked &&
      active?.visible &&
      selected !==
        "background"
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
        return list.map((p) => ({
          ...p,
          dx: next[p.id].x,
          dy: next[p.id].y,
          size: next[p.id].size,
        }))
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
          display
            .filter((p) => p.visible)
            .map((p) => (
              <img
                key={p.id}
                alt={p.name}
                src={p.src}
                draggable={false}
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
                  opacity: p.opacity,
                  transform:
                    "rotate(" + p.angle + "deg) scale(" + p.size / 100 + ")",
                  touchAction: "none",
                  pointerEvents: locked ? "none" : "auto",
                  cursor: "move",
                }}
              />
            ))
        )}
      </div>
    ),
  }
  type Entry = NonNullable<DesignFlowState["final"]>
  const template: Pick<Entry["template"], "canvas" | "imageSlots"> = {
    canvas: { x: 0, y: 0, width: frame.width, height: frame.height },
    imageSlots: [],
  }
  flow.final = ({ template } as Entry)
  return (
    <>
      <header className={s.bar}>
        <button
          disabled={busy}
          onClick={() => {
            if (
              !undo.length ||
              window.confirm(
                "객체 편집을 닫으면 변경 사항이 사라집니다. 원본으로 돌아갈까요?",
              )
            )
              close()
          }}
        >
          ← 원본 보기
        </button>
        <div>
          <button
            disabled={!undo.length || locked}
            onClick={() => {
              version.current++
              set(undo.at(-1)!)
              stack(undo.slice(0, -1))
            }}
          >
            되돌리기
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
          style={{ padding: "22px", position: "relative", top: 0 }}
        >
          <div
            ref={root}
            style={{
              width: "min(100%, 51vh)",
              aspectRatio: frame.width + "/" + frame.height,
              margin: "auto",
              position: "relative",
            }}
          >
            <EditorCanvas flow={flow as DesignFlowState} />
          </div>
        </div>
        <section className={s.panel}>
          <h1>{parts.length ? "객체 편집" : "객체 분리"}</h1>
          {!!parts.length && (
            <>
              <div className={s.tools9}>
                {parts.map((p) => (
                  <button
                    key={p.id}
                    disabled={locked}
                    aria-pressed={p === active}
                    onClick={() => {
                      select(p.id)
                      write("")
                      agree(false)
                    }}
                  >
                    {p.name}
                    {!p.visible && " · 숨김"}
                  </button>
                ))}
              </div>
              {active && selected !== "background" && (
                <fieldset disabled={locked}>
                  <p className={s.help}>
                    {!reveal[selected] || reveal[selected].verdict === "clear"
                      ? "뺀 자리에서 흔적이나 구멍을 찾지 못했어요. 드래그해 보세요."
                      : reveal[selected].verdict === "suspected"
                        ? "옮기거나 숨기면 뺀 자리에 흔적이나 구멍이 보일 수 있어요."
                        : "뺀 자리를 자동으로 확인하지 못했어요. 옮긴 뒤 직접 확인해 주세요."}
                  </p>
                  <div className={s.tools9}>
                    <button onClick={() => patch({ visible: !active.visible })}>
                      {active.visible ? "숨김" : "표시"}
                    </button>
                    <button onClick={() => patch({ angle: active.angle + 15 })}>
                      15° 회전
                    </button>
                    <button
                      onClick={() =>
                        commit([...parts.filter((p) => p !== active), active])
                      }
                    >
                      맨 앞으로
                    </button>
                    <button
                      onClick={() => {
                        commit(parts.filter((p) => p !== active))
                        select("background")
                      }}
                    >
                      삭제
                    </button>
                  </div>
                  <label>
                    크기 {active.size}%{" "}
                    <input
                      type="range"
                      min="50"
                      max="180"
                      value={active.size}
                      onChange={(e) => patch({ size: +e.target.value })}
                    />
                  </label>
                  <label>
                    {" "}
                    투명도{" "}
                    <input
                      type="range"
                      value={100 - active.opacity * 100}
                      onChange={(e) =>
                        patch({ opacity: 1 - +e.target.value / 100 })
                      }
                    />
                  </label>
                </fieldset>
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
                      alt={item.name + " 객체를 뺀 자리"}
                    />
                  )}
                </div>
              ))}
              {!locked && (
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
                문구와 가격, 경계와 잔상을 직접 대조하세요.
              </p>
              {report && <TextReportView report={report} />}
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
                  새 글자가 “{report.value}”와 같은지 눈으로 확인했습니다.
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
              <TextPanel
                key={active.id}
                id={active.id}
                locked={locked}
                replay={replay}
                send={(action, fields) =>
                  request(frame, action, {
                    ...fields,
                    ...(replay ? { mode: "review", consent: "" } : {}),
                  })
                }
                scene={() =>
                  JSON.stringify({
                    version: version.current,
                    parts: parts.map(
                      ({ id, dx, dy, size, angle, opacity, visible, edit }) => ({
                        id,
                        dx,
                        dy,
                        size,
                        angle,
                        opacity,
                        visible,
                        edit,
                      }),
                    ),
                  })
                }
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
                    onRegion(price, rect)
                }}
              />
            )
          ) : (
            (!parts.length ||
              (!replay &&
                active?.visible &&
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
