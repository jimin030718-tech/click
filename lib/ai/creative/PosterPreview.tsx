"use client"

import { useEffect, useRef, useState } from "react"
import ObjectCanvas from "./ObjectCanvas"
import { Icon, PosterCanvas, type Frame, type Rect } from "./PosterCanvas"
import { TextReportView } from "./TextPanel"
import { editCosts } from "./costs"
import s from "./poster.module.css"

const endpoint = "/api/creative-preview"
const examples: Record<string, string[]> = {
  pasta: [
    "파스타",
    "파스타 한 접시를 돋보이게 해 주세요. 가격은 15,000원이고, 빈티지한 이탈리아 식당 분위기가 좋아요.",
  ],
  title: [
    "딸기라떼",
    "딸기라떼 6,500원 신메뉴를 알리고 싶어요. 손글씨로 제목을 크게 넣어 주세요.",
  ],
  burger: [
    "치즈버거",
    "소고기 치즈버거 9,800원. 매장 입구에서 멀리서도 가격이 잘 보이게 만들어 주세요.",
  ],
  latte: [
    "딸기라떼",
    "카페에서 판매하는 딸기라떼 6,500원을 차분한 분위기로 소개해 주세요.",
  ],
  "cafe-strawberry-latte": ["딸기라떼"],
  "korean-kimchi-stew": ["김치찌개"],
  "bakery-strawberry-cake": ["딸기 케이크"],
  "restaurant-cheeseburger": ["치즈버거"],
  "pub-haemul-pajeon": ["해물파전"],
}
const progress: Record<string, string> = {
  "첨부 확인": "첨부한 자료를 확인하고 있어요",
  "저장된 기획과 포스터 확인": "예시 포스터를 불러오고 있어요",
  "저장한 Helium 기획 재검증": "저장한 디자인을 점검하고 있어요",
  "Helium 디자인 기획": "구도와 글자 배치를 기획하고 있어요",
  "기획 검증": "메뉴 정보를 확인하고 있어요",
  "Nano Banana 3 이미지 생성": "포스터를 만들고 있어요",
  "가격 크기·대비 확인": "가격이 잘 보이는지 확인하고 있어요",
  "수정 영역 확인": "선택한 영역을 확인하고 있어요",
  "Nano Banana 3 부분 수정": "선택한 부분을 수정하고 있어요",
  "편집 검증": "수정 결과를 확인하고 있어요",
}
function message(error: string) {
  if (error.includes("직접 지정") || error.includes("표시할 정확한"))
    return "메뉴명과 가격, 행사 조건을 표시 문구에 한 줄씩 적어 주세요."
  if (error.includes("저장된 수정"))
    return "체험에서는 예시 문구와 영역만 수정할 수 있어요. ‘예시 복원’을 눌러 설정을 복원해 주세요."
  if (error.includes("만료"))
    return "미리보기 시간이 지났어요. 처음 화면에서 다시 열어 주세요."
  if (error.includes("429"))
    return "사용량 한도에 도달했어요. 잠시 후 이용해 주세요."
  if (error.includes("첨부") || error.includes("입력"))
    return "입력 내용과 첨부를 확인해 주세요. 사진은 JPG, PNG, WebP로 각각 5MB까지 첨부할 수 있어요."
  if (error.includes("연결") || error.includes("응답"))
    return "서버에 연결할 수 없어요. 연결 상태와 처리 내역을 확인해 주세요."
  if (error.includes("중복") || error.includes("한도"))
    return "이미 접수했거나 사용할 수 있는 횟수를 넘긴 요청이에요."
  if (error.includes("편집") || error.includes("수정"))
    return "수정한 결과를 확인할 수 없어 원본을 유지했어요."
  if (error.includes("기획"))
    return "메뉴와 디자인 요청을 확인하지 못했어요. 가격과 메뉴명을 한 줄씩 적어 주세요."
  return "포스터를 불러오지 못했어요. 아래 상세 정보를 확인해 주세요."
}
function Attachment({
  name,
  label,
  onFile,
  onError,
}: {
  name: string
  label: string
  onFile?: (added: boolean) => void
  onError: (error: string) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [src, show] = useState("")
  useEffect(
    () => () => {
      if (src) URL.revokeObjectURL(src)
    },
    [src],
  )
  function clear() {
    if (ref.current) ref.current.value = ""
    show("")
    onFile?.(false)
  }
  return (
    <div className={s.upload}>
      <input
        type="file"
        hidden
        name={name}
        ref={ref}
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (!f) return
          if (!/^image\/(jpeg|webp|png)$/.test(f.type) || f.size > 5000000) {
            clear()
            onError("첨부 파일 형식 또는 용량 오류")
            return
          }
          show(URL.createObjectURL(f))
          onFile?.(true)
          onError("")
        }}
      />
      <button
        type="button"
        aria-label={label + (src ? " 교체" : " 첨부")}
        onClick={() => ref.current?.click()}
      >
        {src ? (
          <img
            src={src}
            alt={"첨부 " + label}
            onError={() => {
              clear()
              onError("첨부 이미지 손상")
            }}
          />
        ) : (
          <Icon name={name === "photo" ? "photo" : "logo"} />
        )}
        {label}
        {!src && <Icon name="plus" />}
      </button>
      {src && (
        <button
          type="button"
          className={s.remove}
          aria-label={label + " 삭제"}
          onClick={clear}
        >
          <Icon name="close" />
        </button>
      )}
    </div>
  )
}
export default function PosterPreview({
  openLayers,
}: {
  openLayers: () => void
}) {
  const [replay, setReplay] = useState(false)
  const [objects, enableObjects] = useState(false),
    [editing, editObjects] = useState(false)
  const [live, mode] = useState<boolean>(),
    [available, samples] = useState<string[]>([]),
    [memo, write] = useState(""),
    [sample, demo] = useState("pasta"),
    [photo, attach] = useState(false)
  const [busy, stage] = useState(""),
    [error, fail] = useState(""),
    [usage, setUsage] = useState(""),
    [toast, notice] = useState("")
  const [history, setHistory] = useState<Frame[]>([]),
    [draft, setDraft] = useState<Frame>(),
    [compare, toggle] = useState(false)
  const [box, select] = useState<Rect>(),
    [confirmed, confirm] = useState(false),
    [checked, check] = useState(false),
    [instruction, edit] = useState("")
  // 가격 객체 재생성이 불가능할 때만 쓰는 영역 수정(경로 B)의 새 가격
  const [regionPrice, setRegionPrice] = useState("")
  const form = useRef<HTMLFormElement>(null),
    pending = useRef(false),
    dialog = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLTextAreaElement>(null)
  const current = history.at(-1),
    visible = compare ? (draft ? current : history[0]) : draft || current
  const index = available.indexOf(sample)
  const canEdit = !!(current && !replay && (live || current.rect))
  useEffect(() => {
    fetch(endpoint)
      .then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then((r) => {
        mode(r.live)
        setReplay(!!r.replay)
        enableObjects(!!r.objects)
        const list: string[] = r.available.filter((k: string) =>
          Object.prototype.hasOwnProperty.call(examples, k),
        )
        samples(list)
        if (list.length) demo(list[0])
      })
      .catch(() => fail("서버 연결 실패"))
  }, [])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => notice(""), 2500)
    return () => clearTimeout(id)
  }, [toast])
  function reset(frame?: Frame) {
    setRegionPrice("")
    setDraft(undefined)
    toggle(false)
    check(false)
    confirm(false)
    select(frame?.rect)
    fail("")
    edit(
      frame?.expected
        ? (frame.expected.endsWith("원") ? "가격만 " : "제목만 ") +
            frame.expected +
            "으로 바꿔 줘."
        : "",
    )
  }
  function change(b?: Rect) {
    select(b)
    confirm(false)
    fail("")
  }
  function choose(key: string) {
    demo(key)
  }
  function cycle(delta: number) {
    choose(available[(index + delta + available.length) % available.length])
  }
  const exampleKeys = Object.keys(examples).filter(
    (key) => examples[key][1] && (live || available.includes(key)),
  )
  async function submit(action: "generate" | "edit") {
    if (pending.current || live === undefined) return
    if (
      action === "edit" &&
      (!box ||
        !confirmed ||
        !instruction.trim() ||
        !current ||
        draft ||
        compare)
    )
      return
    pending.current = true
    setUsage("")
    stage("서버 연결 중")
    fail("")
    const body =
      action === "generate" ? new FormData(form.current!) : new FormData()
    body.set("action", action)
    body.set("mode", replay ? "review" : live ? "live" : "mock")
    if (action === "edit") {
      body.set("memo", "부분 수정")
      body.set("id", current!.id)
      body.set("rect", JSON.stringify(box))
      body.set("instruction", instruction)
      if (regionPrice) {
        body.set("route", "price")
        body.set("price", regionPrice)
      }
      if (confirmed) {
        body.set("confirmed", "yes")
        body.set("consent", "yes")
      }
    }
    if (action === "generate") {
      body.set("sample", sample)
      body.set(
        "memo",
        memo.trim() || (!live ? examples[sample]?.[1] || "포스터 체험" : ""),
      )
    }
    let reason = "서버 연결 실패 · 개발 서버를 확인하세요."
    try {
      const r = await fetch(endpoint, { method: "POST", body })
      if (!r.ok || !r.body) {
        reason =
          "서버 HTTP " + r.status + " · 설정 또는 첨부 크기를 확인하세요."
        throw Error()
      }
      reason = "응답이 중단됐습니다. 사용량을 확인하세요."
      const reader = r.body.getReader(),
        decoder = new TextDecoder()
      let rest = "",
        frame: Frame | undefined
      try {
        while (true) {
          const { done, value } = await reader.read()
          rest += decoder.decode(value, { stream: !done })
          const lines = rest.split("\n")
          rest = done ? "" : lines.pop()!
          for (const row of lines) {
            if (!row.trim()) continue
            const event = JSON.parse(row)
            if (event.error) {
              reason = event.error
              throw Error()
            }
            if (event.usage)
              setUsage(
                "기획 " +
                  event.usage.llmCalls +
                  "회 · 이미지 " +
                  event.usage.imageCalls +
                  "회 · 분리 " +
                  event.usage.layerCalls +
                  "회",
              )
            if (event.stage)
              stage(progress[event.stage] || "요청을 처리하고 있어요")
            if (event.id)
              frame = { ...event, url: endpoint + "?id=" + event.id }
          }
          if (done) break
        }
      } finally {
        reader.releaseLock()
      }
      if (!frame) throw Error()
      reason = "포스터 이미지 표시 실패"
      const image = new Image()
      image.src = frame.url
      await image.decode()
      if (
        image.naturalWidth !== frame.width ||
        image.naturalHeight !== frame.height
      )
        throw Error()
      window.scrollTo(0, 0)
      if (action === "generate") {
        setHistory([frame])
        reset(frame)
      } else {
        setDraft(frame)
        check(false)
        toggle(false)
      }
    } catch {
      fail(reason)
    } finally {
      pending.current = false
      stage("")
    }
  }

  const alertRef = useRef<HTMLDivElement>(null),
    heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (error) alertRef.current?.scrollIntoView({ block: "nearest" })
  }, [error])
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [current, draft])
  const feedback = (
    <>
      {busy && (
        <p role="status" className={s.busy}>
          {busy}
        </p>
      )}
      {error && (
        <div ref={alertRef} className={s.error} role="alert">
          {message(error)}
          <details>
            <summary>오류 상세 정보</summary>
            {error}
            <br />
            {usage}
          </details>
        </div>
      )}
    </>
  )
  if (editing && current)
    return (
      <main lang="ko" className={s.root}>
        <ObjectCanvas
          replay={replay}
          frame={current}
          close={() => editObjects(false)}
          onRegion={(price, rect) => {
            editObjects(false)
            reset(current)
            setRegionPrice(price)
            select(rect)
            edit("가격만 " + price + "으로 바꿔 줘.")
          }}
        />
      </main>
    )
  const waiting = busy !== "" || live === undefined
  return (
    <main lang="ko" className={s.root}>
      <div hidden={!!current}>
        <div className={s.start}>
          <form
            ref={form}
            onSubmit={(e) => {
              e.preventDefault()
              submit("generate")
            }}
          >
            <fieldset disabled={!!busy}>
              <p className={s.kicker}>
                {replay
                  ? "저장 결과 검토 · 호출 없음"
                  : live
                    ? "라이브 · 유료 AI 제작"
                    : "무료 체험 · 저장 사례"}
              </p>
              <h1>
                오늘은 어떤 메뉴를
                <br />
                홍보할까요<span>?</span>
              </h1>
              <p className={s.intro}>
                메뉴와 가격, 원하는 분위기를 편하게 적어 주세요.
              </p>
              <div className={s.composer}>
                <textarea
                  ref={input}
                  id="memo"
                  aria-label="홍보 메모"
                  name="memo"
                  value={memo}
                  onChange={(e) => write(e.target.value)}
                  required={live}
                  maxLength={2000}
                  placeholder="예) 파스타 15,000원, 빈티지한 이탈리아 식당 느낌으로 만들어 주세요."
                />
                <div className={s.attachments}>
                  <Attachment
                    name="photo"
                    label="상품 사진"
                    onFile={attach}
                    onError={fail}
                  />
                  <Attachment name="logo" label="로고" onError={fail} />
                </div>
              </div>
              <div className={s.hints}>
                <span>
                  {photo
                    ? "사진을 누르면 교체할 수 있어요."
                    : "사진이 없으면 실제 상품과 다를 수 있어요."}
                </span>
                {exampleKeys.length > 0 && (
                  <button
                    type="button"
                    onClick={() => dialog.current?.showModal()}
                  >
                    <Icon name="idea" />
                    입력 예시
                  </button>
                )}
              </div>
              {live && (
                <>
                  <details className={s.fine}>
                    <summary>표시 문구 직접 지정 (선택)</summary>
                    <label className={s.label}>
                      포스터에 꼭 넣을 문구
                      <textarea
                        name="copy"
                        maxLength={400}
                        rows={2}
                        className={s.text}
                        placeholder="메뉴명, 가격, 조건을 한 줄씩 적어 주세요."
                      />
                    </label>
                  </details>
                  {!replay && (
                    <label className={s.agree}>
                      <input
                        type="checkbox"
                        required
                        name="consent"
                        value="yes"
                      />
                      자료 사용 권한이 있으며 외부 전송, 로컬 기록 저장과 유료
                      기획·생성 각 1회에 동의합니다.
                    </label>
                  )}
                </>
              )}
              <button
                className={s.primary}
                disabled={waiting || (!live && !available.length)}
              >
                {busy
                  ? "처리 중"
                  : live
                    ? replay
                      ? "저장한 포스터 열기"
                      : "포스터 만들기"
                    : "포스터 만들기 체험"}
                <Icon name="arrow" />
              </button>
              {!live && (
                <p className={s.note}>
                  {available.length
                    ? "무료 체험은 입력과 관계없이 선택한 포스터 예시를 사용해요."
                    : live === undefined
                      ? "체험 준비 중"
                      : "이 기기에 저장된 예시가 없습니다. 레이어 편집을 이용해 주세요."}
                </p>
              )}
              {!current && feedback}
              <details className={s.dev}>
                <summary>개발자 설정</summary>
                {replay ? (
                  <p>저장 시 사용한 문장과 첨부를 그대로 입력하세요.</p>
                ) : live ? (
                  <>
                    <p>fal Helium · Nano Banana 3</p>
                    <label>
                      <input type="checkbox" name="resume" value="yes" /> 동일
                      요청 포스터 복원 또는 기획 재검증
                    </label>
                  </>
                ) : (
                  <label>
                    저장된 사례
                    <select
                      name="sample"
                      value={sample}
                      onChange={(e) => choose(e.target.value)}
                    >
                      {available.map((k) => (
                        <option value={k} key={k}>
                          Phase {k === "pasta" ? 7 : examples[k][1] ? 5 : 6} ·{" "}
                          {examples[k][0]} · {k}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </details>
            </fieldset>
          </form>
          {available.length > 0 && (
            <aside className={s.gallery} aria-label="완성 포스터 예시">
              <div className={s.deck}>
                {(available.length >= 3 ? [-1, 1, 0] : [0]).map((offset) => {
                  const key =
                    available[
                      (index + offset + available.length) % available.length
                    ]
                  return (
                    <img
                      key={key}
                      data-side={offset}
                      src={endpoint + "?cover=" + key}
                      alt={offset ? "" : examples[key][0] + " 광고 예시"}
                      draggable={false}
                    />
                  )
                })}
              </div>
              <div className={s.caption}>
                {available.length > 1 && (
                  <button
                    aria-label="이전 포스터 예시"
                    disabled={!!busy}
                    onClick={() => cycle(-1)}
                  >
                    <Icon name="prev" />
                  </button>
                )}
                <div aria-live="polite">
                  <b>{examples[sample][0]}</b>
                  <span>
                    {examples[sample][1] ? "부분 수정 체험" : "미리보기 전용"}
                  </span>
                </div>
                {available.length > 1 && (
                  <button
                    aria-label="다음 포스터 예시"
                    disabled={!!busy}
                    onClick={() => cycle(1)}
                  >
                    <Icon name="next" />
                  </button>
                )}
              </div>
            </aside>
          )}
        </div>
        <div className={s.alternative}>
          <button onClick={openLayers} disabled={!!busy}>
            <Icon name="logo" />
            레이어 편집으로 이동
            <Icon name="next" />
          </button>
        </div>
      </div>
      <dialog ref={dialog} className={s.dialog} aria-labelledby="ideas">
        <header>
          <h2 id="ideas">이렇게 요청해 보세요</h2>
          <button aria-label="닫기" onClick={() => dialog.current?.close()}>
            <Icon name="close" />
          </button>
        </header>
        {exampleKeys.map((k) => (
          <button
            key={k}
            className={s.example}
            onClick={() => {
              write(examples[k][1])
              if (available.includes(k)) choose(k)
              dialog.current?.close()
              input.current?.focus()
            }}
          >
            <span>
              <b>{examples[k][0]}</b>
              {examples[k][1]}
            </span>
            <Icon name="arrow" />
          </button>
        ))}
      </dialog>
      {current && visible && (
        <>
          <header className={s.bar}>
            <button
              disabled={!!busy}
              onClick={() => {
                setHistory([])
                reset()
                window.scrollTo(0, 0)
              }}
            >
              <Icon name="back" />
              제작 화면
            </button>
            <div>
              {!draft && history.length > 1 && (
                <button
                  disabled={!!busy}
                  onClick={() => {
                    setHistory(history.slice(0, -1))
                    reset(history.at(-2))
                    notice("이전 포스터로 되돌렸어요.")
                  }}
                >
                  <Icon name="undo" />
                  되돌리기
                </button>
              )}
              {!draft && !busy && (
                <a
                  className={s.download}
                  href={visible.url}
                  download="CLICK-poster.png"
                >
                  <Icon name="download" />
                  PNG 저장
                </a>
              )}
            </div>
          </header>
          <div className={s.work}>
            <PosterCanvas
              frame={visible}
              box={box}
              change={change}
              locked={!!busy || !!draft}
              comparing={compare}
              canSelect={canEdit}
            />
            <section className={s.panel}>
              {objects &&
                !busy &&
                !draft &&
                !compare &&
                history.length === 1 && (
                  <button
                    className={s.secondary}
                    onClick={() => editObjects(true)}
                  >
                    {replay ? "저장한 객체 열기" : "객체 분리"}
                  </button>
                )}
              <p className={s.kicker}>
                {visible.report
                  ? "영역 수정 · 독립 객체 아님"
                  : regionPrice
                    ? "영역 수정 · 유료 1회"
                    : draft
                      ? "수정 결과"
                      : canEdit
                        ? "부분 수정"
                        : "포스터 미리보기"}
              </p>
              <h1 ref={heading} tabIndex={-1}>
                {/* 휴대폰에서는 위의 작은 제목이 숨겨지므로 편집 유형을 여기에도 적습니다. */}
                {visible.report
                  ? "영역 수정 결과"
                  : regionPrice
                  ? "영역 수정으로 가격 바꾸기"
                  : draft
                  ? "마음에 드시나요?"
                  : canEdit
                    ? "어디를 바꿀까요?"
                    : "문구와 상품을 확인해 주세요"}
              </h1>
              {(visible.price?.status === "warn" ||
                visible.price?.status === "human") && (
                <div className={s.warning} role="status">
                  <b>
                    {visible.price.status === "warn"
                      ? "가격이 잘 안 보일 수 있어요"
                      : "가격은 직접 확인해 주세요"}
                  </b>
                  {visible.price.messages.map((text) => (
                    <div key={text}>{text}</div>
                  ))}
                </div>
              )}
              {(draft || history.length > 1) && (
                <button
                  className={s.secondary}
                  aria-pressed={compare}
                  disabled={!!busy}
                  onClick={() => toggle(!compare)}
                >
                  <Icon name="compare" />
                  {compare
                    ? "결과 보기"
                    : draft
                      ? "수정 전 비교"
                      : "최초 원본 비교"}
                </button>
              )}
              <fieldset disabled={!!busy || compare}>
                {draft ? (
                  <>
                    <p className={s.help}>
                      선택한 부분만 바꿨어요. 문구와 가격, 상품 주변을 확대해서
                      확인해 주세요.
                    </p>
                    {draft.report && <TextReportView report={draft.report} />}
                    <label className={s.agree}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => check(e.target.checked)}
                      />
                      수정 내용과 이미지에 이상이 없어요.
                    </label>
                    <button
                      className={s.primary}
                      disabled={!checked}
                      onClick={() => {
                        setHistory([...history, draft])
                        reset()
                        notice("수정한 포스터를 적용했어요.")
                      }}
                    >
                      수정 적용
                      <Icon name="check" />
                    </button>
                    <button
                      className={s.secondary}
                      onClick={() => {
                        setDraft(undefined)
                        check(false)
                      }}
                    >
                      수정 취소
                    </button>
                  </>
                ) : canEdit ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      submit("edit")
                    }}
                  >
                    <label className={s.label}>
                      수정 요청
                      <textarea
                        className={s.text}
                        name="instruction"
                        rows={3}
                        maxLength={400}
                        value={instruction}
                        readOnly={!!regionPrice}
                        onChange={(e) => {
                          edit(e.target.value)
                          confirm(false)
                          fail("")
                        }}
                        placeholder="예) 가격만 8,500원으로 바꿔 주세요."
                      />
                    </label>
                    {regionPrice && (
                      <>
                        <p className={s.help}>
                          예상 비용 {editCosts.region.label} · 실제 금액은 호출
                          후 기록됩니다. 가격이 독립 객체로 남지 않고 포스터
                          이미지에 합쳐집니다.
                        </p>
                        <button
                          type="button"
                          className={s.secondary}
                          onClick={() => reset(current)}
                        >
                          영역 수정 그만두기
                        </button>
                      </>
                    )}
                    <div className={s.areaInfo}>
                      <b>
                        <Icon name={box ? "check" : "select"} />
                        {box ? "수정 영역 선택됨" : "영역을 선택해 주세요"}
                      </b>
                      {current.rect && (
                        <button type="button" onClick={() => reset(current)}>
                          예시 복원
                        </button>
                      )}
                    </div>
                    <p className={s.help}>
                      {live
                        ? "포스터 아래에서 선택 도구를 누르고 바꿀 부분만 드래그하세요. 다른 부분은 그대로 유지됩니다."
                        : "무료 체험은 예시 문구와 지정된 영역으로만 수정돼요. 영역을 바꿨다면 예시를 복원하세요."}
                    </p>
                    {box && (
                      <details className={s.fine}>
                        <summary>영역 미세 조정</summary>
                        <div>
                          {(["x", "y", "width", "height"] as const).map(
                            (k, i) => (
                              <label key={k}>
                                {["가로 위치", "세로 위치", "너비", "높이"][i]}
                                <input
                                  type="number"
                                  value={box[k]}
                                  min={i < 2 ? 0 : 1}
                                  onChange={(e) => {
                                    const max = [
                                      current.width - box.width,
                                      current.height - box.height,
                                      current.width - box.x,
                                      current.height - box.y,
                                    ][i]
                                    change({
                                      ...box,
                                      [k]: Math.min(
                                        max,
                                        Math.max(
                                          i < 2 ? 0 : 1,
                                          Math.round(+e.target.value),
                                        ),
                                      ),
                                    })
                                  }}
                                />
                              </label>
                            ),
                          )}
                        </div>
                      </details>
                    )}
                    <label className={s.agree}>
                      <input
                        type="checkbox"
                        checked={confirmed}
                        disabled={!box}
                        onChange={(e) => confirm(e.target.checked)}
                      />
                      수정할 부분과 요청을 확인했어요.
                      {live && " 외부 전송과 유료 수정 1회에 동의합니다."}
                    </label>
                    <button
                      className={s.primary}
                      disabled={
                        !confirmed || !box || !instruction.trim() || !!busy
                      }
                    >
                      {busy ? "수정 중" : "선택한 부분만 수정"}
                      <Icon name="arrow" />
                    </button>
                  </form>
                ) : (
                  <p className={s.help}>
                    {replay
                      ? "검토 모드에서 유료 수정은 꺼져 있습니다."
                      : history.length > 1
                        ? "적용된 결과를 저장하거나 이전 포스터로 되돌릴 수 있어요."
                        : "미리보기 전용 예시입니다. 부분 수정은 파스타와 수정 체험 예시에서 이용할 수 있어요."}
                  </p>
                )}
              </fieldset>
              {feedback}
              <details className={s.dev}>
                <summary>포스터 정보</summary>
                {visible.width} × {visible.height} px · PNG
                <br />
                {usage}
                {visible.validation && (
                  <p>
                    선택 밖 변경{" "}
                    {visible.validation.changedOutsideMaskPixelCount}픽셀 ·{" "}
                    {visible.report
                      ? visible.report.text.message
                      : "문자 자동 검증 미실시"}
                  </p>
                )}
              </details>
            </section>
          </div>
        </>
      )}
      {toast && (
        <div role="status" className={s.toast}>
          {toast}
        </div>
      )}
    </main>
  )
}
