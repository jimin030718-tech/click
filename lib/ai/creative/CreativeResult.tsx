"use client"

// 완성된 포스터 화면. 저장한 편집본이 있으면 편집본을 먼저 보여 주고, 원본은 "원본"이라고 표시합니다.
// 편집본을 준비하지 못했을 때 원본을 대신 보여 주지 않습니다.
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Icon, PosterCanvas } from "./PosterCanvas"
import { editedFile, file, type Job } from "./studioClient"
import s from "./poster.module.css"

/** 보관 목록의 작은 그림 */
export function PosterThumb({ poster }: { poster: Job }) {
  const [failed, setFailed] = useState(false)
  const { id, edited } = poster
  if (edited === undefined || (edited && failed))
    return <span className={s.blankThumb}>{edited ? "편집본을 불러오지 못했어요" : "편집했는지 확인하지 못했어요"}</span>
  return (
    <img
      src={edited ? editedFile(id, edited, "webp") : file(id, "preview.webp")}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}

export default function CreativeResult({
  poster,
  checking,
  recheck,
  edit,
  lost,
  startOriginal = false,
  busy = false,
  before,
  say,
  done,
  children,
}: {
  poster: Job
  /** 편집본이 있는지 서버에 묻는 중 */
  checking: boolean
  recheck: () => void
  edit: () => void
  /** 원본 그림을 열 수 없음 */
  lost: () => void
  /** 처음에 편집본 대신 원본을 보여 줄지 */
  startOriginal?: boolean
  /** 이 포스터를 말로 고치는 중. 편집 화면으로 넘어가지 않게 합니다. */
  busy?: boolean
  /** 방금 말로 고친 포스터일 때, 고치기 전 그림의 주소 */
  before?: string
  /** 말로 고치기 칸. 지금 보고 있는 그림(편집본 번호 또는 원본 null)을 알려 줍니다. */
  say?: (shown: { edited: string | null; ready: boolean }) => ReactNode
  /** 방금 말로 고친 포스터일 때 고르는 버튼. 있으면 확인과 저장보다 먼저 보여 줍니다. */
  done?: ReactNode
  children: ReactNode
}) {
  const { id, edited } = poster
  const [original, setOriginal] = useState(startOriginal)
  const [past, setPast] = useState(false) // 고치기 전 그림을 보는 중
  const [failed, setFailed] = useState(false)
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])

  const versions = edited !== null
  const showOriginal = original || !versions
  const ready = showOriginal || (!!edited && !failed)
  const old = past && done ? before : undefined
  const name = done ? (old ? "고치기 전" : "고친 뒤") : versions ? (showOriginal ? "원본" : "편집본") : ""

  function show(next: boolean) {
    setOriginal(next)
    setChecked(false)
    setError("")
  }

  // 링크로 바로 받으면 실패했을 때 오류 글이 파일로 저장되므로, 다 받은 뒤에 저장합니다.
  async function saveEdited() {
    if ((!showOriginal && !edited) || saving) return
    setSaving(true)
    setError("")
    try {
      const response = await fetch(showOriginal ? file(id, "poster.png") + "?download=1" : editedFile(id, edited!, "png"), { cache: "no-store" })
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        throw new Error(body?.error)
      }
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement("a")
      link.href = url
      link.download = "CLICK-poster.png"
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) {
      setError("PNG를 내려받지 못했어요. " + ((e instanceof Error && !(e instanceof TypeError) && e.message) || "잠시 후 다시 눌러 주세요."))
    } finally {
      setSaving(false)
    }
  }

  const save = (
    <>
      <Icon name="download" />
      {saving ? "PNG 만드는 중" : `${name} PNG 저장`.trim()}
    </>
  )
  return (
    <div className={s.work}>
      {ready ? (
        <div style={{ display: "contents" }} onErrorCapture={() => (old ? setPast(false) : showOriginal ? lost() : setFailed(true))}>
          <PosterCanvas
            key={name}
            frame={{
              id,
              width: 3,
              height: 4,
              url: old ? old : showOriginal ? file(id, "preview.webp") : editedFile(id, edited!, "webp"),
            }}
            change={() => {}}
            locked
            comparing={false}
            canSelect={false}
            label={name}
          />
        </div>
      ) : (
        <section className={s.canvas} aria-label="포스터 미리보기">
          <p className={s.blank} role="status">
            {checking
              ? "편집본을 확인하고 있어요."
              : edited
                ? "편집본을 불러오지 못했어요."
                : "편집한 포스터인지 확인하지 못했어요."}
          </p>
        </section>
      )}
      <section className={s.panel}>
        <p className={s.kicker}>완성된 포스터</p>
        <h1 ref={heading} tabIndex={-1}>
          {done ? "고친 그림을 확인해 주세요" : "글자를 확인해 주세요"}
        </h1>
        {done && before && (
          <div className={s.versions} role="group" aria-label="비교해서 보기">
            <button type="button" aria-pressed={!!old} onClick={() => setPast(true)}>
              고치기 전
            </button>
            <button type="button" aria-pressed={!old} onClick={() => setPast(false)}>
              고친 뒤
            </button>
          </div>
        )}
        {done || <>
        {versions && (
          <div className={s.versions} role="group" aria-label="볼 포스터">
            <button type="button" aria-pressed={!showOriginal} onClick={() => show(false)}>
              편집본
            </button>
            <button type="button" aria-pressed={showOriginal} onClick={() => show(true)}>
              원본
            </button>
          </div>
        )}
        {versions && showOriginal && (
          <p className={s.warning}>편집하기 전의 원본이에요. 바꾼 가격이나 상품명이 들어 있지 않아요.</p>
        )}
        {!ready && !checking && (
          <div className={s.warning} role="alert">
            {edited ? "저장한 편집 내용은 그대로 있어요." : "편집했다면 그 내용은 그대로 있어요."} 다시 확인하거나 편집하기를 눌러 열어 주세요.
            <button
              type="button"
              className={s.secondary}
              onClick={() => {
                setFailed(false)
                recheck()
              }}
            >
              다시 확인
            </button>
          </div>
        )}
        <p className={s.help}>
          AI가 그린 글자는 틀릴 수 있어요. 포스터를 확대해서 상품명과 가격이 맞는지 꼭 확인해 주세요.
        </p>
        <label className={s.agree}>
          <input
            type="checkbox"
            checked={checked && ready}
            disabled={!ready}
            onChange={(e) => setChecked(e.target.checked)}
          />
          상품명과 가격을 직접 확인했어요.
        </label>
          <button className={s.primary} disabled={!checked || !ready || saving} onClick={saveEdited}>
            {save}
          </button>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        {say?.({ edited: showOriginal ? null : edited!, ready })}
        <button className={s.secondary} disabled={busy} onClick={edit}>
          세부 편집
        </button>
        {children}
        </>}
      </section>
    </div>
  )
}
