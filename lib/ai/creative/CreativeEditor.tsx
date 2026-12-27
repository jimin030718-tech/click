"use client"

// 완성한 포스터 편집: 처음 한 번 조각으로 나누고(유료), 그 뒤에는 저장한 조각을 엽니다.
import { useCallback, useEffect, useRef, useState } from "react"
import ObjectCanvas, { type EditService, type MadeEdit, type Part, type Reveal } from "./ObjectCanvas"
import { sourceId } from "./objectTools"
import { Icon, PosterCanvas } from "./PosterCanvas"
import { blockedBy, call, file, Refused, sendJson, stages, waitJob, type Job, type Usage } from "./studioClient"
import s from "./poster.module.css"

type State = Pick<Part, "id" | "dx" | "dy" | "size" | "angle" | "opacity" | "visible" | "edit" | "locked" | "tint">
type Project = {
  usage: Usage
  active: Job | null
  layers: null | {
    width: number
    height: number
    parts: Omit<Part, "src">[]
    reveal: Record<string, { name: string; verdict: Reveal[string]["verdict"]; image: boolean }>
  }
  scene?: { parts: State[] } | null
  edits?: {
    key: string
    part: string
    value: string
    previous: string | null
    box: MadeEdit["box"]
    warnings: string[]
  }[]
}

const madeEdits = (poster: string, project: Project): MadeEdit[] =>
  (project.edits ?? []).map(({ key, part, box, value, previous, warnings }) => ({
    key,
    part,
    box,
    src: file(poster, `edit-${key}.png`),
    report: { value, previous, warnings, changedOutside: 0, text: { status: "human", text: "", message: "" }, reused: false },
  }))

export default function CreativeEditor({ poster, close, change }: { poster: Job; close: () => void; /** 말로 고치기가 켜져 있음 */ change?: boolean }) {
  const [project, setProject] = useState<Project>()
  const latest = useRef<Project>(undefined)
  const [job, setJob] = useState<Job>() // 기다리는 분리 작업
  const [stage, setStage] = useState("")
  const [consent, setConsent] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState("")
  const [stuck, setStuck] = useState(false)
  const life = useRef<AbortController>(undefined)
  const alert = useRef<HTMLDivElement>(null)

  const refresh = useCallback(async () => {
    const next = await call<Project>("/projects/" + poster.id)
    latest.current = next
    setProject(next)
    return next
  }, [poster.id])

  const follow = useCallback(
    async (start: Job) => {
      const { signal } = life.current!
      setJob(start)
      try {
        const done = await waitJob(start.id, setJob, signal)
        if (done.status !== "succeeded") setError(done.message || "편집용으로 나누지 못했어요.")
        await refresh()
      } catch (e) {
        if (signal.aborted) return
        setError((e as Error).message)
        setStuck(true)
      }
      setJob(undefined)
    },
    [refresh],
  )

  const load = useCallback(async () => {
    setError("")
    setStuck(false)
    try {
      const next = await refresh()
      if (next.active?.kind === "split") follow(next.active)
    } catch (e) {
      setError((e as Error).message)
      setStuck(true)
    }
  }, [refresh, follow])

  useEffect(() => {
    life.current = new AbortController()
    load()
    return () => life.current?.abort()
  }, [load])
  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: "nearest" })
  }, [error])

  async function split() {
    if (sending || job) return
    setSending(true)
    setError("")
    try {
      const body = JSON.stringify({ kind: "split", parentId: poster.id, consent: consent ? "yes" : "" })
      follow((await sendJson<{ job: Job }>("/jobs", body)).job)
    } catch (e) {
      // 답을 못 받았어도 접수됐을 수 있으므로 진행 중인 작업부터 찾습니다.
      const next = await refresh().catch(() => null)
      if (next?.active?.kind === "split") follow(next.active)
      else if (!next?.layers) setError((e as Error).message)
    } finally {
      setSending(false)
    }
  }

  // 접수된 글자 작업이 끝나면 저장된 새 글자를 돌려줍니다.
  const finishText = useCallback(
    async (start: Job): Promise<MadeEdit> => {
      const show = (next: Job) => setStage(stages.text[next.status] ?? "")
      show(start)
      try {
        const done = await waitJob(start.id, show, life.current!.signal)
        const next = await refresh()
        const made = madeEdits(poster.id, next).find((edit) => edit.key === done.id)
        if (!made) throw new Refused(done.message || "새 글자를 만들지 못했어요.")
        return made
      } finally {
        setStage("")
      }
    },
    [poster.id, refresh],
  )

  const hint = change && <p className={s.help}>그림 추가·삭제는 완성 화면의 말로 고치기에서 할 수 있어요.</p>

  if (project?.layers) {
    const { width, height, parts, reveal } = project.layers
    const originals: Part[] = parts.map((part) => ({ ...part, src: file(poster.id, `part-${part.id}.png`) }))
    const edits = madeEdits(poster.id, project)
    const restored = project.scene?.parts.flatMap((state) => {
      const part = originals.find((item) => item.id === sourceId(state.id))
      if (!part) return []
      const edit = edits.find((item) => item.key === state.edit)
      return [{ ...part, ...(edit && { ...edit.box, src: edit.src }), ...state }]
    })
    const blocked = blockedBy(project.usage.text)
    const service: EditService = {
      originals,
      parts: restored ?? originals,
      reveal: Object.fromEntries(
        Object.entries(reveal).map(([id, item]) => [
          id,
          { ...item, image: item.image ? file(poster.id, `reveal-${id}.png`) : undefined },
        ]),
      ),
      edits,
      stage,
      left: project.usage.text.remaining,
      blocked,
      check: async (fields) => {
        const { check } = await sendJson<{ check: object }>("/check", JSON.stringify({ ...fields, parentId: poster.id }))
        return check
      },
      change: async (fields) => {
        let started: Job
        try {
          const body = { ...fields, kind: "text", key: crypto.randomUUID(), parentId: poster.id, consent: "yes" }
          started = (await sendJson<{ job: Job }>("/jobs", JSON.stringify(body))).job
        } catch (e) {
          const next = await refresh().catch(() => null)
          if (e instanceof Refused || next?.active?.kind !== "text") throw e
          started = next.active
        }
        return finishText(started)
      },
      resume: project.active?.kind === "text" ? () => finishText(project.active!) : undefined,
      save: async (scene, leaving) => {
        const result = await sendJson<{ edited: string | null }>("/projects/" + poster.id, scene, { method: "PUT", keepalive: leaving })
        return result.edited
      },
    }
    return (
      <>
      <ObjectCanvas
        frame={{ id: poster.id, width, height, url: file(poster.id, "preview.webp") }}
        close={close}
        replay={false}
        service={service}
      />
      {hint}
      </>
    )
  }

  const quota = project?.usage.split
  const blocked = project ? blockedBy(quota) : ""
  const waiting = sending || !!job
  return (
    <>
      <header className={s.bar}>
        <button onClick={close}>
          <Icon name="back" />
          결과로 돌아가기
        </button>
      </header>
      <div className={s.work}>
        <PosterCanvas
          frame={{ id: poster.id, width: 3, height: 4, url: file(poster.id, "preview.webp") }}
          change={() => {}}
          locked
          comparing={false}
          canSelect={false}
        />
        <section className={s.panel}>
          <p className={s.kicker}>포스터 편집</p>
          <h1>편집할 수 있게 나눌까요?</h1>
          {!project && !error && <p className={s.busy}>편집 자료를 불러오고 있어요</p>}
          {project && (
            <>
              <p className={s.help}>
                배경, 상품, 글자를 나누면 각각 옮기거나 크기를 바꾸고 숨길 수 있어요.
                상품명과 가격은 분리된 경우에만 다시 만들 수 있어요.
              </p>
              <p className={s.help}>한 포스터에 한 번만 하면 되고 보통 2~3분 걸려요. 지금 포스터는 그대로 남아요.</p>
              <label className={s.agree}>
                <input
                  type="checkbox"
                  disabled={waiting}
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                <span>포스터를 외부 AI 서비스(fal)로 보내고, 오늘 나누기 1번을 쓰는 것에 동의해요.</span>
              </label>
              <button className={s.primary} disabled={waiting || !consent || !!blocked} onClick={split}>
                {waiting ? "나누는 중" : "나누고 편집하기"}
              </button>
              {!waiting && (
                <p className={s.note}>{blocked || `오늘 ${quota!.limit}번 중 ${quota!.remaining}번 더 할 수 있어요.`}</p>
              )}
            </>
          )}
          {hint}
          {waiting && (
            <div role="status" className={s.busy}>
              <span>
                {(job && stages.split[job.status]) || stages.split.reserved}
                <br />
                {job ? "화면을 닫아도 1시간 안에 돌아오면 이어서 볼 수 있어요." : "잠시만 이 화면을 열어 두세요."}
              </span>
            </div>
          )}
          {error && (
            <div ref={alert} className={s.error} role="alert">
              {error}
              {stuck && (
                <div>
                  <button className={s.secondary} onClick={load}>
                    다시 확인
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </>
  )
}
