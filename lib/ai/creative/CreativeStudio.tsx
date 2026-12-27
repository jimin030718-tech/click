"use client"

// 허용된 계정에게만 보이는 실제 AI 포스터 화면: 입력 → 진행 → 결과 → PNG 저장
import { useCallback, useEffect, useRef, useState } from "react"
import CreativeEditor from "./CreativeEditor"
import { ChangeDone, ChangeForm, type Wish } from "./ChangePanel"
import CreativeResult, { PosterThumb } from "./CreativeResult"
import { Icon } from "./PosterCanvas"
import {
  blockedBy, call, editedFile, file, POLL_MS, Refused, sendJson, stages as allStages, type Job, type Usage,
} from "./studioClient"
import s from "./poster.module.css"

type Status = {
  available: boolean
  local?: boolean
  audit?: boolean
  approved?: boolean
  integration?: boolean
  usage?: Usage
  active?: Job | null
  posters?: Job[]
  keep?: { count: number; days: number }
  /** 말로 고치기를 쓸 수 있는지 */
  change?: boolean
}

/** 말로 고치는 일. edited: 바탕으로 쓴 편집본 번호(null 이면 원본), before: 고치기 전 그림 */
type Change = { parent: Job; edited: string | null; request: string; before: string }

/** 비교해서 볼 그림을 미리 받아 둡니다. 못 받으면 비교 버튼만 없습니다. */
async function picture(url: string) {
  try {
    const response = await fetch(url, { cache: "no-store" })
    return response.ok ? URL.createObjectURL(await response.blob()) : ""
  } catch {
    return ""
  }
}

const stages = allStages.generate
const day = (value: string) =>
  new Date(value).toLocaleString("ko-KR", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })

/** 보내기 전에 사진을 줄입니다. 서버가 한 번에 받을 수 있는 크기가 4.5MB라서 필요합니다. */
async function shrink(source: File, logo: boolean): Promise<Blob> {
  const bitmap = await createImageBitmap(source)
  const scale = Math.min(1, (logo ? 900 : 1600) / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext("2d")!
  if (!logo) {
    context.fillStyle = "white"
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, logo ? "image/png" : "image/jpeg", 0.9),
  )
  if (!blob) throw new Error()
  return blob
}

function Attachment({
  label,
  logo = false,
  value,
  change,
  fail,
}: {
  label: string
  logo?: boolean
  value?: Blob
  change: (value?: Blob) => void
  fail: (error: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [src, setSrc] = useState("")
  useEffect(() => {
    if (!value) return setSrc("")
    const url = URL.createObjectURL(value)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [value])
  return (
    <div className={s.upload}>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp"
        onChange={async (e) => {
          const picked = e.target.files?.[0]
          e.target.value = ""
          if (!picked) return
          try {
            if (!/^image\/(png|jpeg|webp)$/.test(picked.type)) throw new Error()
            change(await shrink(picked, logo))
            fail("")
          } catch {
            fail("사진을 읽지 못했어요. JPG, PNG, WebP 사진으로 바꿔 주세요.")
          }
        }}
      />
      <button type="button" aria-label={label + (src ? " 교체" : " 첨부")} onClick={() => input.current?.click()}>
        {src ? <img src={src} alt={"첨부한 " + label} /> : <Icon name={logo ? "logo" : "photo"} />}
        {label}
        {!src && <Icon name="plus" />}
      </button>
      {src && (
        <button type="button" className={s.remove} aria-label={label + " 삭제"} onClick={() => change()}>
          <Icon name="close" />
        </button>
      )}
    </div>
  )
}

export default function CreativeStudio() {
  const [status, setStatus] = useState<Status>()
  const [memo, setMemo] = useState("")
  const [copy, setCopy] = useState("")
  const [photo, setPhoto] = useState<Blob>()
  const [logo, setLogo] = useState<Blob>()
  const [consent, setConsent] = useState(false)
  const [job, setJob] = useState<Job>() // 기다리는 작업
  const [poster, setPoster] = useState<Job>() // 보고 있는 결과
  const [editing, setEditing] = useState(false)
  const [checking, setChecking] = useState(false) // 편집본이 있는지 확인하는 중
  const [sending, setSending] = useState(false)
  const [planning, setPlanning] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [removing, setRemoving] = useState(false)
  const [lost, setLost] = useState(false)
  const [wish, setWish] = useState<Wish & { id: string }>({ id: "", text: "", agreed: false })
  const [change, setChange] = useState<Change>() // 말로 고치는 중
  const [made, setMade] = useState<Change & { id: string }>() // 방금 말로 고친 포스터
  const changing = useRef<Change>(undefined)
  const changeKey = useRef({ content: "", key: "" })
  // 같은 내용을 다시 보내면 같은 번호를 써서 두 번 결제되지 않게 합니다.
  const requestKey = useRef("")
  const pending = useRef(false)
  const alert = useRef<HTMLDivElement>(null)

  const refresh = useCallback(async () => {
    const next = await call<Status>("/status")
    setStatus(next)
    return next
  }, [])

  // 하던 일을 이어서 보여 줍니다. 나누기나 글자 바꾸기였으면 그 포스터의 편집 화면을 엽니다.
  const resume = useCallback((next: Status) => {
    if (!next.active) return false
    if (next.active.kind === "generate") setJob(next.active)
    else {
      const parent = next.posters?.find((item) => item.id === next.active!.parentId)
      if (!parent) return false
      setPoster(parent)
      setEditing(true)
    }
    return true
  }, [])

  const load = useCallback(async () => {
    try {
      const next = await refresh()
      setError("")
      resume(next)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [refresh, resume])
  useEffect(() => void load(), [load])
  useEffect(() => {
    if (!sending) return
    let stopped = false
    const timer = setInterval(async () => {
      const current = await call<Status>("/status").catch(() => null)
      if (!stopped && current?.active?.kind === "generate" && current.active.status === "reserved")
        setPlanning(true)
    }, 1800)
    return () => { stopped = true; clearInterval(timer) }
  }, [sending])

  function follow(next?: Change) {
    changing.current = next
    setChange(next)
  }

  function open(done: Job) {
    setMade(undefined)
    setPoster(done)
    setEditing(false)
    setError("")
    setNotice("")
    window.scrollTo(0, 0)
  }

  // 편집본이 있는지 서버에 다시 묻습니다. 답을 받기 전에는 원본을 편집본처럼 보여 주지 않습니다.
  async function recheck(target: Job) {
    setChecking(true)
    setPoster({ ...target, edited: undefined })
    try {
      const found = (await refresh()).posters?.find((item) => item.id === target.id)
      if (found) setPoster((now) => (now?.id === target.id ? found : now))
    } catch {
      // 화면이 "불러오지 못했어요"와 다시 확인 버튼을 보여 줍니다.
    } finally {
      setChecking(false)
    }
  }

  async function remove(target: Job) {
    if (
      removing ||
      !window.confirm(
        `${day(target.createdAt)} 포스터를 지울까요?\n\n이미지와 편집한 내용이 모두 지워지고 되돌릴 수 없어요. 오늘 쓴 횟수는 돌아오지 않아요.`,
      )
    )
      return
    setRemoving(true)
    setError("")
    setNotice("")
    try {
      await call("/projects/" + target.id, { method: "DELETE" })
      setPoster(undefined)
      setNotice("포스터를 지웠어요.")
      setStatus((now) => now && { ...now, posters: now.posters?.filter((item) => item.id !== target.id) })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setRemoving(false)
      refresh().catch(() => {})
    }
  }

  // 끝날 때까지 몇 초마다 물어봅니다. 묻는 것은 무료입니다.
  const jobId = job?.id
  useEffect(() => {
    if (!jobId || lost) return
    let stopped = false
    let misses = 0
    let timer: ReturnType<typeof setTimeout>
    const ask = async () => {
      try {
        const { job: next } = await call<{ job: Job }>("/jobs/" + jobId)
        if (stopped) return
        misses = 0
        if (stages[next.status]) {
          setJob(next)
        } else {
          const from = changing.current
          setJob(undefined)
          follow()
          if (next.status === "succeeded") {
            open({ ...next, edited: null })
            if (from) setMade({ ...from, id: next.id })
          } else setError(next.message || "포스터를 만들지 못했어요.")
          refresh().catch(() => {})
          return
        }
      } catch (e) {
        if (stopped) return
        if (++misses >= 5) {
          setError((e as Error).message)
          setLost(true)
          return
        }
      }
      timer = setTimeout(ask, POLL_MS)
    }
    timer = setTimeout(ask, 1000)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [jobId, lost, refresh])

  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: "nearest" })
  }, [error])
  useEffect(() => {
    if (notice) alert.current?.scrollIntoView({ block: "nearest" })
  }, [notice])
  useEffect(() => {
    requestKey.current = ""
  }, [memo, copy, photo, logo])

  async function submit() {
    if (pending.current || job || !status || blocked) return
    pending.current = true
    setPlanning(false)
    setSending(true)
    setError("")
    setNotice("")
    const body = new FormData()
    body.set("key", (requestKey.current ||= crypto.randomUUID()))
    body.set("memo", memo)
    body.set("copy", copy)
    if (photo) body.set("photo", photo, "photo.jpg")
    if (logo) body.set("logo", logo, "logo.png")
    body.set("consent", consent ? "yes" : "")
    try {
      const { job: next } = await call<{ job: Job }>("/jobs", { method: "POST", body })
      requestKey.current = ""
      setLost(false)
      setJob(next)
    } catch (e) {
      if (e instanceof Refused) requestKey.current = ""
      // 답을 못 받았어도 접수됐을 수 있으므로 진행 중인 작업부터 찾습니다.
      const next = await refresh().catch(() => null)
      if (!next || !resume(next)) setError((e as Error).message)
    } finally {
      pending.current = false
      setSending(false)
    }
  }

  // 완성된 포스터를 말로 고칩니다. 고친 그림은 새 포스터가 되고 지금 포스터는 그대로입니다.
  async function sayChange(parent: Job, edited: string | null, request: string, again = false) {
    if (pending.current || job) return
    pending.current = true
    setError("")
    setNotice("")
    // 답을 못 받아 같은 내용을 다시 보낼 때는 같은 번호를 써서 두 번 결제되지 않게 합니다.
    const content = JSON.stringify([parent.id, edited, request])
    if (again || changeKey.current.content !== content) changeKey.current = { content, key: crypto.randomUUID() }
    follow({ parent, edited, request, before: "" })
    picture(edited === null ? file(parent.id, "preview.webp") : editedFile(parent.id, edited, "webp")).then((before) => {
      if (changing.current?.parent.id === parent.id) follow({ ...changing.current, before })
      else setMade((now) => now && { ...now, before: now.before || before })
    })
    const accepted = (next: Job) => {
      setLost(false)
      setJob(next)
    }
    try {
      const body = { kind: "change", key: changeKey.current.key, parentId: parent.id, edited, request, consent: "yes" }
      accepted((await sendJson<{ job: Job }>("/jobs", JSON.stringify(body))).job)
      changeKey.current = { content: "", key: "" }
    } catch (e) {
      if (e instanceof Refused) changeKey.current = { content: "", key: "" }
      // 답을 못 받았어도 접수됐을 수 있으므로 진행 중인 작업부터 찾습니다.
      const active = (await refresh().catch(() => null))?.active
      if (!(e instanceof Refused) && active?.kind === "generate") accepted(active)
      else {
        follow()
        setError((e as Error).message)
      }
    } finally {
      pending.current = false
    }
  }

  const quota = status?.usage?.generate
  const posters = status?.posters ?? []
  const keep = status?.keep
  const full = !!keep && posters.length >= keep.count
  const waiting = sending || !!job || !!change
  const blocked = status?.integration && (photo || logo) ? "이번 검증에서는 첨부 사진을 보내지 않아요. 첨부를 제거하면 만들 수 있어요." :
    status?.approved === false ? "새 생성은 승인이 필요해요. 입력한 내용은 그대로 유지돼요." :
    status?.integration && quota?.remaining === 0 ? "승인된 생성 횟수를 모두 사용했어요." :
    status ? blockedBy(status.available ? quota : undefined) : ""

  const cannotChange = !status ? "아직 준비 중이에요." :
    status.approved === false ? "새 생성은 승인이 필요해요." : blockedBy(status.available ? quota : undefined)
  const fullNotice = full && (
    <p className={s.warning}>
      포스터는 {keep.count}개까지 보관해요. 새 포스터가 완성되면 가장 오래된 포스터(
      {day(posters[posters.length - 1].createdAt)})가 자동으로 지워져요. 필요하면 먼저 저장해 주세요.
      {poster?.id === posters[posters.length - 1].id && " 지금 고치는 이 포스터가 가장 오래된 포스터예요."}
    </p>
  )

  const feedback = !error ? (
    notice && (
      <div ref={alert} className={s.done} role="status">
        {notice}
      </div>
    )
  ) : (
    <div ref={alert} className={s.error} role="alert">
      {error}
      {error.includes("로그인이 만료") && <a href="/login?callbackUrl=/creative">다시 로그인</a>}
      {(lost || !status) && (
        <div>
          <button
            type="button"
            className={s.secondary}
            onClick={() => {
              setError("")
              setLost(false)
              if (!job) load()
            }}
          >
            다시 확인
          </button>
        </div>
      )}
    </div>
  )

  if (poster && editing)
    return (
      <main lang="ko" className={s.root}>
        <CreativeEditor
          key={poster.id}
          poster={poster}
          change={status?.change}
          close={() => {
            open(poster)
            recheck(poster)
          }}
        />
      </main>
    )

  if (poster) {
    const mine = made?.id === poster.id ? made : undefined
    const origin = mine && posters.find((item) => item.id === mine.parent.id)
    return (
      <main lang="ko" className={s.root}>
        <header className={s.bar}>
          <button onClick={() => {
            const saved = posters.find(item => item.id === poster.id)?.memo
            if (saved) { setMemo(saved); setCopy(""); setPhoto(undefined); setLogo(undefined) }
            setConsent(false)
            setPoster(undefined)
            setError("")
            window.scrollTo(0, 0)
          }}><Icon name="back" />입력 수정</button>
          <button
            onClick={() => {
              setMemo(""); setCopy(""); setPhoto(undefined); setLogo(undefined); setConsent(false)
              setPoster(undefined)
              setError("")
              window.scrollTo(0, 0)
            }}
          >
            <Icon name="plus" />
            새로 만들기
          </button>
        </header>
        <CreativeResult
          key={poster.id + (poster.edited ?? "") + (mine ? "-made" : "")}
          startOriginal={change?.parent.id === poster.id && change.edited === null}
          busy={!!change}
          before={mine?.before}
          done={mine && (
            <ChangeDone
              gone={!origin}
              blocked={cannotChange}
              keep={() => setMade(undefined)}
              back={() => open(origin!)}
              again={() => {
                open(origin!)
                setWish({ id: origin!.id, text: mine.request, agreed: true })
                sayChange(origin!, mine.edited, mine.request, true)
              }}
            />
          )}
          say={status?.change ? ({ edited, ready }) => (
            <ChangeForm
              wish={wish.id === poster.id ? wish : { text: "", agreed: false }}
              setWish={(next) => setWish({ ...next, id: poster.id })}
              running={!!change}
              job={job}
              blocked={cannotChange || (ready ? "" : "포스터 화면이 준비되면 고칠 수 있어요.")}
              left={quota ? `오늘 ${quota.limit}번 중 ${quota.remaining}번 더 만들 수 있어요. 고치기도 1번으로 세요.` : ""}
              send={(request) => sayChange(poster, edited, request)}
            >
              {fullNotice}
            </ChangeForm>
          ) : undefined}
          poster={poster}
          checking={checking}
          recheck={() => recheck(poster)}
          edit={() => {
            setEditing(true)
            window.scrollTo(0, 0)
          }}
          lost={() => {
            setPoster(undefined)
            setError("포스터를 불러오지 못했어요. 보관 기간이 지났을 수 있어요.")
          }}
        >
          <p className={s.help}>객체를 나누면 위치와 크기를 조절할 수 있어요.</p>
          {keep && (
            <p className={s.help}>
              {day(poster.createdAt)}에 만들었어요. {keep.days}일이 지나면 열 수 없고 자동으로 지워져요.
            </p>
          )}
          <button className={s.erase} disabled={removing || !!change} onClick={() => remove(poster)}>
            {removing ? "지우는 중" : "이 포스터 지우기"}
          </button>
          {feedback}
        </CreativeResult>
      </main>
    )
  }

  return (
    <main lang="ko" className={s.root}>
      <div className={s.start}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <fieldset disabled={waiting}>
            <p className={s.kicker}>{status?.local ? "AI 포스터 · 실제 유료 제작" : "AI 포스터"}</p>
            <h1>
              오늘은 어떤 메뉴를
              <br />
              홍보할까요<span>?</span>
            </h1>
            <p className={s.intro}>메뉴만 적어도 돼요. 가격이나 행사 조건, 원하는 분위기가 있다면 함께 알려 주세요.</p>
            <div className={s.composer}>
              <textarea
                aria-label="홍보할 내용"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                required
                maxLength={2000}
                placeholder="카페 온담이에요. 겨울 신메뉴 생딸기라떼 6500원, 매일 10시부터 9시까지 해요. 산뜻하게 만들어 주세요."
              />
              <div className={s.attachments}>
                <Attachment label="상품 사진" value={photo} change={setPhoto} fail={setError} />
                <Attachment label="로고" logo value={logo} change={setLogo} fail={setError} />
              </div>
            </div>
            <div className={s.hints}>
              <span>{photo ? "사진을 누르면 바꿀 수 있어요." : "사진이 없으면 실제 상품과 다를 수 있어요."}</span>
            </div>
            <details className={s.fine}>
              <summary>포스터에 꼭 넣을 문구 (선택)</summary>
              <p id="copy-help" className={s.help}>적은 글이 포스터에 그대로 들어가요. 부탁이 아니라 문구만 적어 주세요.</p>
              <textarea
                className={s.text}
                aria-label="포스터에 꼭 넣을 문구 (선택)"
                aria-describedby="copy-help"
                rows={3}
                maxLength={400}
                value={copy}
                onChange={(e) => setCopy(e.target.value)}
                placeholder="네이버 영수증 리뷰 시 음료수 1캔 제공"
              />
            </details>
            <label className={s.agree}>
              <input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>
                사용할 권한이 있는 자료이고, 포스터를 만들기 위해 외부 AI 서비스(fal)로 보내는 것에 동의해요.
              </span>
            </label>
            <details className={s.fine}>
            <summary>사진과 포스터 보관 안내</summary>
            <ul className={s.report} aria-label="자료 보관 안내">
              {status?.local ? (
                <li>이 PC에 결과와 작업 기록{status.audit ? ", 입력 내용, 기획안과 전송 문안" : ""}을 저장해요. 최근 {keep?.count ?? 20}개까지 {keep?.days ?? 7}일간 화면에서 열 수 있어요.</li>
              ) : <>
              <li>홍보할 내용과 사진·로고는 포스터를 만들 때만 보내고, CLICK에는 따로 저장하지 않아요.</li>
              <li>
                포스터에 꼭 넣을 문구는 포스터가 완성되지 않아도 보관했다가 {keep?.days ?? 7}일 뒤에 자동으로 지워요.
              </li>
              <li>
                완성된 포스터와 그 안의 문구는 {keep?.days ?? 7}일 동안, 최근 {keep?.count ?? 20}개까지 보관해요. 그 뒤에는 열 수
                없고 자동으로 지워져요.
              </li>
              </>}
              <li>보관 중인 포스터는 직접 지울 수 있어요. 나누거나 글자를 바꾸는 중이면 끝난 뒤에 지울 수 있어요.</li>
            </ul>
            </details>
            {fullNotice}
            <button className={s.primary} disabled={!status || !!blocked}>
              {waiting ? "만드는 중" : status?.approved === false ? "생성 승인 대기 중" : "포스터 만들기"}
              <Icon name="arrow" />
            </button>
            {!waiting && status && (
              <p className={s.note}>
                {blocked || `오늘 ${quota!.limit}번 중 ${quota!.remaining}번 더 만들 수 있어요. 보통 1~2분 걸려요.`}
                {status.approved === false && <button type="button" className={s.secondary} onClick={() => void load()}>승인 상태 확인</button>}
              </p>
            )}
          </fieldset>
          </form>
          {waiting && !lost ? (
            <div role="status" className={s.busy}>
              <span>
                <strong>{(job && stages[job.status]) || (planning ? stages.reserved : "요청을 분석하고 있어요")}</strong>
                <br />
                {job
                  ? "보통 1~2분 걸려요. 접수 후 취소할 수 없어요. 화면을 닫았다면 1시간 안에 다시 열어 주세요."
                  : "잠시만 이 화면을 열어 두세요."}
              </span>
            </div>
          ) : posters.length > 0 ? (
            <section aria-labelledby="kept" className={s.kept}>
              <h2 id="kept">
                최근 만든 포스터
              </h2>
              <ul>
                {posters.map((item) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => open(item)} aria-label={day(item.createdAt) + (item.edited ? " 편집본" : " 포스터") + " 보기"}>
                      <PosterThumb key={item.edited ?? ""} poster={item} />
                      <span>
                        {day(item.createdAt)}
                        {item.edited && <b> · 편집본</b>}
                      </span>
                    </button>
                    <button
                      type="button"
                      className={s.erase}
                      disabled={removing}
                      onClick={() => remove(item)}
                      aria-label={day(item.createdAt) + " 포스터 지우기"}
                    >
                      지우기
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {feedback}
      </div>
    </main>
  )
}
