"use client"

import { useEffect, useState, useRef } from "react"
import PosterPreview from "./PosterPreview"
import { mockPlan } from "./mockAction"
import type { create } from "./engine"
import {
  toEditor,
  preserveEdits,
  type Scene,
  type Asset,
  type Layer,
} from "./editorBridge"
import { renderScene, renderLayer, verifySplit } from "./renderScene"

type Input = Parameters<typeof create>[0]
type Version = { pages: Scene[], edits: string[], split: boolean }
type Project = { input: Input, assets: Asset[], date: string, history: Version[] }
const key = "click-creative-1"
const labels = {
  background: "배경",
  decoration: "장식",
  product: "상품",
  text: "문구",
  logo: "로고",
}
const button =
  "rounded-full border border-black/20 px-4 py-2 text-sm font-bold disabled:opacity-40"
const field = "w-full rounded-2xl border border-black/15 bg-white p-4 text-base"
async function plan(input: Input, date: string, assets: Asset[]) {
  const result = await mockPlan(input, date)
  if (!result.design) throw Error(result.error)
  return result.design.pages.map((_, i) => toEditor(result, assets, i))
}
async function attach(file: File, id: string, role: string) {
  if (
    file.size > 10000000 ||
    !["image/png", "image/jpeg", "image/webp"].includes(file.type)
  )
    throw Error("10MB 이하 PNG, JPG, WebP 사진을 선택하세요.")
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement("canvas")
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return {
    id,
    role,
    ratio: canvas.width / canvas.height,
    src: canvas.toDataURL(role === "logo" ? "image/png" : "image/webp", 0.92),
  }
}
export default function Creative() {
  const [poster, setPoster] = useState(true)
  if (process.env.NODE_ENV !== "development") return <LayerCreative />
  return <>
    <div hidden={!poster}><PosterPreview openLayers={() => setPoster(false)} /></div>
    {!poster && <>
      <div className="mx-auto max-w-5xl px-5 pt-6">
        <button className={button} onClick={() => setPoster(true)}>← 광고 포스터로 돌아가기</button>
      </div>
      <LayerCreative />
    </>}
  </>
}
function LayerCreative() {
  const [project, setProject] = useState<Project>()
  const [memo, setMemo] = useState("")
  const [edit, setEdit] = useState("")
  const [files, setFiles] = useState<File[]>([])
  const [logo, setLogo] = useState<File>()
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")
  const [page, setPage] = useState(0)
  const [compare, setCompare] = useState(false)
  const [selected, select] = useState(0)
  const [ready, setReady] = useState<Scene>()
  const preview = useRef<HTMLDivElement>(null)
  const thumbnail = useRef<HTMLDivElement>(null)
  const history = project?.history ?? []
  const current = history[history.length - 1]
  const scene = (compare ? history[0] : current)?.pages[page]
  const layer = scene?.layers[selected]
  useEffect(() => {
    if (!current?.split || compare || !layer) return
    let active = true
    renderLayer(scene, { ...layer, visible: true }, 0.25).then(canvas => {
      if (active) thumbnail.current?.replaceChildren(canvas)
    }).catch(() => { if (active) thumbnail.current?.replaceChildren() })
    return () => { active = false }
  }, [scene, current?.split, compare, layer])
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(key)
      if (raw) {
        const saved: Project = JSON.parse(raw)
        for (const v of saved.history)
          for (const p of v.pages)
            for (const l of p.layers)
              if (l.src) l.src = saved.assets.find((a) => a.id === l.src)?.src
        setProject(saved)
        setMemo(saved.input.memo)
      }
    } catch {
      setError("이 탭의 저장본을 불러올 수 없습니다.")
    }
  }, [])
  useEffect(() => {
    if (!scene) return
    let active = true
    renderScene(scene)
      .then((canvas) => {
        if (!active) return
        canvas.className = "w-full shadow-lg"
        canvas.ariaLabel = scene.layers
          .filter((l) => l.visible)
          .map((l) => l.text)
          .join(" ")
        preview.current?.replaceChildren(canvas)
        setReady(scene)
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [scene])
  function save(next: Project) {
    try {
      const assets = new Map(next.assets.map((a) => [a.src, a.id]))
      sessionStorage.setItem(
        key,
        JSON.stringify(next, function (k, v) {
          return k === "src" && "kind" in this ? assets.get(v) : v
        }),
      )
      setProject(next)
      setCompare(false)
      setError("")
    } catch {
      setError("탭에 저장하지 못해 이전 작업을 유지합니다. 첨부 용량이나 브라우저 저장 설정을 확인하세요.")
    }
  }
  async function split() {
    setBusy("레이어별로 그린 뒤 원본과 비교하고 있어요")
    try {
      for (const item of current.pages) await verifySplit(item)
      commit({ ...current, split: true })
    } catch {
      setError("레이어 재합성을 확인하지 못해 원본을 유지합니다.")
    } finally {
      setBusy("")
    }
  }
  function commit(v: Version) {
    save({
      ...project!,
      history: [history[0], ...history.slice(1).slice(-18), v],
    })
  }
  async function generate() {
    setBusy("첨부 자료와 문구를 정리하고 있어요")
    try {
      await new Promise((r) => setTimeout(r, 30))
      if (files.length + Number(!!logo) > 8)
        throw Error("첨부는 최대 8개입니다.")
      const assets: Asset[] = [],
        docs: Input["docs"] = []
      for (const [i, file] of files.entries()) {
        if (/\.txt$/i.test(file.name)) {
          if (file.size > 51200)
            throw Error("텍스트 파일은 50KB까지 첨부할 수 있어요.")
          docs.push({ id: "doc" + i, text: await file.text() })
        } else assets.push(await attach(file, "photo" + i, "food"))
      }
      if (logo) assets.push(await attach(logo, "photo" + files.length, "logo"))
      const input = {
        memo,
        docs,
        photos: assets.map(({ id, role, ratio }) => ({ id, role, ratio })),
        edits: [],
      }
      const date = new Date().toISOString()
      const pages = await plan(input, date, assets)
      save({
        input,
        date,
        assets,
        history: [{ pages, edits: [], split: false }],
      })
      setPage(0)
      select(0)
      setEdit("")
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy("")
    }
  }
  async function revise() {
    if (!project) return
    try {
      const { input, date, assets } = project
      const edits = [...current.edits, edit.trim()]
      setBusy("수정 내용을 반영하고 있어요")
      const before = await plan({ ...input, edits: current.edits }, date, assets)
      const pages = (await plan({ ...input, edits }, date, assets)).map((p, i) =>
        before[i] && current.pages[i]
          ? preserveEdits(before[i], current.pages[i], p)
          : p,
      )
      commit({ ...current, pages, edits })
      setPage(0)
      select(0)
      setEdit("")
    } catch {
      setError(
        "수정할 항목을 하나만 지정해 주세요. 예시처럼 가격이나 사진 크기를 바꿀 수 있어요.",
      )
    } finally { setBusy("") }
  }
  function change(patch: Partial<Layer>, offset = 0) {
    const layers = scene.layers.slice()
    layers.splice(selected, 1)
    layers.splice(selected + offset, 0, { ...layer, ...patch })
    select(selected + offset)
    commit({
      ...current,
      pages: current.pages.map((p, i) => (i === page ? { ...p, layers } : p)),
    })
  }
  return (
    <main className="mx-auto min-h-[70vh] max-w-5xl px-5 py-10 sm:py-16">
      <div
        className={
          scene ? "grid items-start gap-8 md:grid-cols-2" : "mx-auto max-w-2xl"
        }
      >
        <section className="min-w-0 space-y-5">
          <p className="text-sm font-bold text-[var(--ink-soft)]">
            CLICK V2 · 무료 모의 제작
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            {scene ? "포스터가 준비됐어요" : "무엇을 홍보할까요?"}
          </h1>
          <details open={!scene} className="space-y-3">
            <summary className={scene ? "cursor-pointer font-bold" : "hidden"}>
              새 포스터 만들기
            </summary>
            <textarea
              className={field}
              rows={5}
              value={memo}
              maxLength={5000}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="신메뉴 생딸기라떼 6500원 출시"
              aria-label="홍보 메모"
            />
            <label className="block text-sm">
              상품 사진 또는 메뉴·가격 TXT (TXT만 넣으면 메뉴판 제작)
              <input
                className="block w-full py-2 file:mr-2 file:rounded-full file:bg-black/5 file:px-3 file:py-2"
                type="file"
                multiple
                accept=".txt,image/png,image/jpeg,image/webp"
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              />
            </label>
            <label className="block text-sm">
              로고
              <input
                className="block w-full py-2 file:mr-2 file:rounded-full file:bg-black/5 file:px-3 file:py-2"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => setLogo(e.target.files?.[0])}
              />
            </label>
            <button
              className="next-button"
              disabled={!!busy || (!memo.trim() && !files.length)}
              onClick={generate}
            >
              {scene ? "현재 작업 교체" : "포스터 만들기"} <span>→</span>
            </button>
          </details>
          <p className="text-sm text-[var(--ink-soft)]">
            메모·TXT와 사진의 용도·비율은 CLICK 서버에서 처리합니다.
            사진과 결과는 이 탭에 저장되며 새로 만들면 이전 작업을 교체합니다.
          </p>
          <p role="status">
            {busy ||
              error ||
              (scene && ready !== scene ? "포스터를 그리고 있어요" : "")}
          </p>
          {scene && <div ref={preview} className="mx-auto max-w-[420px]" />}
        </section>
        {scene && project && (
          <fieldset disabled={!!busy} className="min-w-0 space-y-4 md:pt-10">
            {(compare ? history[0] : current).pages.length > 1 &&
              (compare ? history[0] : current).pages.map((_, i) => (
                <button
                  key={i}
                  className={button}
                  onClick={() => {
                    setPage(i)
                    select(0)
                  }}
                >
                  {i + 1}쪽
                </button>
              ))}
            <button
              className="next-button w-full"
              disabled={ready !== scene}
              onClick={() => {
                const a = document.createElement("a")
                a.href = preview.current!.querySelector("canvas")!.toDataURL()
                a.download = "CLICK-MOCK-" + (page + 1) + ".png"
                a.click()
              }}
            >
              PNG 다운로드 <span>↓</span>
            </button>
            <div className="flex flex-wrap gap-2">
              <button
                className={button}
                disabled={history.length < 2}
                onClick={() => {
                  save({ ...project, history: history.slice(0, -1) })
                  setPage(0)
                  select(0)
                }}
              >
                되돌리기
              </button>
              <button
                className={button}
                onClick={() => {
                  setPage(0)
                  setCompare(!compare)
                }}
              >
                {compare ? "편집본 보기" : "최초 디자인 보기"}
              </button>
            </div>
            {!compare && (
              <>
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault()
                    revise()
                  }}
                >
                  <input
                    className={field}
                    value={edit}
                    onChange={(e) => setEdit(e.target.value)}
                    placeholder="가격만 8500원으로 변경"
                    maxLength={300}
                  />
                  <button className={button} disabled={!!busy || !edit.trim()}>
                    수정 적용
                  </button>
                </form>
                {!current.split ? (
                  <button
                    className={button}
                    onClick={split}
                  >
                    레이어 분리 · 모의
                  </button>
                ) : (
                  layer && (
                    <div className="space-y-3 rounded-2xl border border-black/10 p-4">
                      <select
                        aria-label="레이어"
                        className={field}
                        value={selected}
                        onChange={(e) => select(+e.target.value)}
                      >
                        {scene.layers.map((l, i) => (
                          <option key={l.id} value={i}>
                            {labels[l.kind]} {l.text?.slice(0, 18)}
                          </option>
                        ))}
                      </select>
                      <div className="flex flex-wrap items-center gap-2">
                        <div ref={thumbnail} className="w-[150px] bg-black/10" />
                        <button className={button} onClick={async () => {
                          try {
                            const canvas = await renderLayer(scene, { ...layer, visible: true })
                            const link = document.createElement("a")
                            link.href = canvas.toDataURL()
                            link.download = "CLICK-layer-" + (selected + 1) + ".png"
                            link.click()
                          } catch { setError("레이어를 저장하지 못했습니다.") }
                        }}>선택 레이어 PNG</button>
                      </div>
                      <label>
                        <input
                          type="checkbox"
                          checked={layer.visible}
                          onChange={() => change({ visible: !layer.visible })}
                        />{" "}
                        표시
                      </label>
                      {(["x", "y", "w", "h", "opacity"] as const).map(
                        (k, i) => (
                          <label
                            className="flex items-center justify-between gap-3"
                            key={k}
                          >
                            {
                              [
                                "가로 위치",
                                "세로 위치",
                                "너비",
                                "높이",
                                "투명도",
                              ][i]
                            }
                            <input
                              className="w-1/2"
                              type="range"
                              min={i < 2 ? -1 : i < 4 ? 0.01 : 0}
                              max={i === 4 ? 1 : 2}
                              step=".01"
                              value={layer[k]}
                              onChange={(e) => change({ [k]: +e.target.value })}
                            />
                          </label>
                        ),
                      )}
                      <button
                        className={button}
                        disabled={!selected}
                        onClick={() => change({}, -1)}
                      >
                        뒤로
                      </button>
                      <button
                        className={button}
                        disabled={selected === scene.layers.length - 1}
                        onClick={() => change({}, 1)}
                      >
                        앞으로
                      </button>
                    </div>
                  )
                )}
              </>
            )}
            <button
              className={button}
              onClick={() => {
                sessionStorage.removeItem(key)
                location.reload()
              }}
            >
              이 탭의 작업 삭제
            </button>
          </fieldset>
        )}
      </div>
    </main>
  )
}
