"use client"
// 가격·상품명 객체 전용 패널: 무료 사전 검사 → 상자와 예상 비용 확인 → 승인 1회 호출.
// 자동 재시도, 동의 없는 상자 확장, A→B 자동 전환은 없습니다.
import { useState } from "react"
import { editCosts } from "./costs"
import type { Rect } from "./PosterCanvas"
import s from "./poster.module.css"

type Slot = { name: string; used: boolean; ready: boolean }
type Check = {
  value: string
  previous: string | null
  region?: Rect
  ghost: { verdict: "clear" | "suspected" | "unknown" }
  hidden: string
  ratio: number
  wide: {
    outside: boolean
    overlaps: { name: string; percent: number }[]
    align: "left" | "center" | "right"
    preview: string
    key: string
  } | null
  saved: boolean
  objectSlot: Slot
  regionSlot: Slot
}
export type TextReport = {
  previous: string | null
  value: string
  changedOutside: number
  text: { status: "match" | "human"; text: string; message: string }
  warnings: string[]
  reused: boolean
}
export type Edit = {
  key: string
  src: string
  box: Record<"x" | "y" | "w" | "h", number>
}
type Send = (action: string, fields: Record<string, string>) => Promise<any>

const copy = {
  price: {
    label: "새 가격",
    object: "가격 객체 재생성",
    placeholder: "예) 8,500원",
    run: "가격만 다시 만들기",
    max: 14,
  },
  title: {
    label: "새 상품명",
    object: "상품명 객체 재생성",
    placeholder: "예) 딸기라떼",
    run: "상품명만 다시 만들기",
    max: 20,
  },
}

export function TextReportView({ report, simple = false }: { report: TextReport; simple?: boolean }) {
  return (
    <ul className={s.report}>
      <li>
        {report.previous === report.value
          ? report.value + " · 같은 문구로 다시 그렸어요"
          : (report.previous ? report.previous + " → " : "") + report.value}
      </li>
      <li>
        {simple
          ? "글자 자리 밖은 하나도 바뀌지 않았어요."
          : `글자 자리 밖에서 바뀐 픽셀: ${report.changedOutside.toLocaleString()}개`}
      </li>
      {!simple && (
        <li>
          글자 인식: {report.text.message}
          {report.text.text && " (읽은 글자: " + report.text.text + ")"}
        </li>
      )}
      {report.warnings.map((warning) => (
        <li key={warning}>{warning}</li>
      ))}
      {report.reused && <li>저장된 결과를 다시 검사했습니다. 추가 호출 0회</li>}
    </ul>
  )
}

export default function TextPanel({
  id,
  send,
  scene,
  locked,
  replay,
  onBusy,
  onError,
  onResult,
  onRegion,
  service,
}: {
  id: "price" | "title"
  send: Send
  scene: () => string
  locked: boolean
  replay: boolean
  onBusy: (busy: boolean) => void
  onError: (message: string) => void
  onResult: (edit: Edit, report: TextReport) => void
  onRegion: (price: string, rect: Rect) => void
  // 배포 화면이면 남은 횟수와 할 수 없는 이유를 받습니다.
  service?: { left: number; blocked: string }
}) {
  const words = copy[id]
  const [value, write] = useState(""),
    [check, setCheck] = useState<Check>(),
    [fit, choose] = useState<"" | "keep" | "wide">(""),
    [redraw, setRedraw] = useState(false),
    [clean, confirmClean] = useState(false),
    [consent, agree] = useState(false)
  async function call(work: () => Promise<void>) {
    if (locked) return
    onBusy(true)
    onError("")
    try {
      await work()
    } catch (e) {
      onError(e instanceof Error ? e.message : "원본을 유지했습니다.")
    } finally {
      onBusy(false)
    }
  }
  const inspect = async () => {
    agree(false)
    confirmClean(false)
    choose("")
    setCheck(undefined)
    setCheck(
      (await send("textCheck", { part: id, value: redraw ? "" : value, redraw: redraw ? "yes" : "", scene: scene(), consent: "" }))
        .check,
    )
  }
  const regenerate = () =>
    call(async () => {
      agree(false)
      try {
        const { edit, report } = await send("text", {
          part: id,
          value: check!.value,
          redraw: redraw ? "yes" : "",
          scene: scene(),
          fit,
          agreed: fit === "wide" ? check!.wide!.key : "",
          ghostConfirmed: clean ? "yes" : "",
        })
        const { key, src, x, y, w, h } = edit
        onResult({ key, src, box: { x, y, w, h } }, report)
      } catch (e) {
        // 실패해도 승인은 이미 쓰였을 수 있으므로 무료 검사만 다시 합니다. 유료 호출은 반복하지 않습니다.
        await inspect().catch(() => {})
        throw e
      }
    })
  const ghost = check && check.ghost.verdict !== "clear"
  const free = check?.saved
  const possible = !!check && (free || (!replay && check.objectSlot.ready))
  const wide = check?.wide
  // 가격의 영역 수정(경로 B)은 잔상이 있거나 가격 객체 승인을 이미 쓴 뒤에만 보여 줍니다.
  const region =
    !!check?.region && !replay && (ghost || check.objectSlot.used)
  const smaller = check ? Math.round((1 - 1 / check.ratio) * 100) : 0
  return (
    <fieldset disabled={locked}>
      <label className={s.agree}>
        <input
          type="checkbox"
          checked={redraw}
          onChange={(e) => {
            setRedraw(e.target.checked)
            setCheck(undefined)
          }}
        />
        글자가 잘못 그려졌어요. 같은 문구로 다시 만들래요.
      </label>
      {!redraw && <label className={s.label}>
        {words.label}
        <input
          className={s.text}
          value={value}
          inputMode={id === "price" ? "numeric" : "text"}
          maxLength={words.max}
          placeholder={words.placeholder}
          onChange={(e) => {
            write(e.target.value)
            setCheck(undefined)
          }}
        />
      </label>}
      {!check ? (
        <button
          className={s.secondary}
          disabled={!redraw && !value.trim()}
          onClick={() => call(inspect)}
        >
          {service ? (redraw ? "다시 만들기 전에 미리 확인하기" : "바꾸기 전에 미리 확인하기") : "무료 사전 검사 · 예상 비용 보기"}
        </button>
      ) : (
        <>
          <p className={s.help}>
            <b>{redraw ? "같은 문구로 다시 만들기" : service ? words.label : words.object}</b> ·{" "}
            {check.previous && check.previous !== check.value && check.previous + " → "}
            {check.value}
            <br />
            {service
              ? service.blocked || "오늘 " + service.left + "번 더 바꿀 수 있어요."
              : free
              ? "저장된 결과가 있어 추가 비용이 없습니다."
              : "예상 비용 " +
                editCosts[id].label +
                " · 1회 · 실제 금액은 호출 후 기록됩니다."}
          </p>
          {id === "title" && !redraw && (
            <p className={s.help}>
              글자만 바뀌고 상품 그림은 그대로예요. 새 이름과 그림이 맞는지
              확인하세요.
            </p>
          )}
          <img
            className={s.proof}
            src={check.hidden}
            alt="글자를 숨긴 자리"
          />
          <p className={s.help}>
            {ghost
              ? "글자를 숨긴 자리에 이전 글자가 남아 있을 수 있어요. 위 그림을 확인해 주세요."
              : "글자를 숨긴 자리입니다. 자동 검사에서 잔상을 찾지 못했어요."}
          </p>
          {/* 미리보기는 무료라서 승인량이 0이어도 보여 줍니다. */}
          {wide && (
            <div className={s.widen} role="radiogroup" aria-label="상자 크기">
              <b>
                {possible
                  ? "글자가 길어져요. 상자를 어떻게 할까요?"
                  : "글자가 길어져요. 상자 넓히기 미리보기"}
              </b>
              <img src={wide.preview} alt="넓힌 상자 미리보기" />
              <p className={s.help}>
                점선은 지금 상자, 초록 선은 넓힌 상자(예상)예요.
              </p>
              {wide.outside && (
                <p className={s.warning}>
                  넓힌 상자가 포스터 밖으로 나가서 쓸 수 없어요. 글자를 옮기거나
                  줄인 뒤 다시 검사해 주세요.
                </p>
              )}
              {wide.overlaps.length > 0 && (
                <p className={s.warning}>
                  늘어난 자리가{" "}
                  {wide.overlaps
                    .map((item) => item.name + "(약 " + item.percent + "%)")
                    .join(", ")}
                  과 겹쳐요. 빨간 부분을 확인하세요.
                </p>
              )}
              {!wide.outside && !wide.overlaps.length && (
                <p className={s.help}>다른 그림이나 포스터 밖과 겹치지 않아요.</p>
              )}
              {possible && (
                <>
                  <label className={s.agree}>
                    <input
                      type="radio"
                      name="fit"
                      disabled={wide.outside}
                      checked={fit === "wide"}
                      onChange={() => choose("wide")}
                    />
                    넓힌 상자에 동의합니다. 글자 크기를 유지합니다.
                  </label>
                  <label className={s.agree}>
                    <input
                      type="radio"
                      name="fit"
                      disabled={check.ratio > 2}
                      checked={fit === "keep"}
                      onChange={() => choose("keep")}
                    />
                    지금 상자에 맞춥니다. 글자가 약 {smaller}% 작아집니다.
                  </label>
                </>
              )}
            </div>
          )}
          {possible && ghost && (
            <label className={s.agree}>
              <input
                type="checkbox"
                checked={clean}
                onChange={(e) => confirmClean(e.target.checked)}
              />
              직접 확인했고 이전 글자의 흔적이 없습니다.
            </label>
          )}
          {possible && !free && (
            <label className={s.agree}>
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => agree(e.target.checked)}
              />
              {service
                ? "글자 그림과 원래 글자, 새 글자를 외부 AI 서비스(fal)로 보내고, 오늘 글자 바꾸기 1번을 쓰는 것에 동의해요."
                : "글자 이미지의 fal 전송, 로컬 저장과 유료 수정 1회에 동의합니다."}
            </label>
          )}
          {possible ? (
            <button
              className={s.primary}
              disabled={
                (!free && !consent) || (!!ghost && !clean) || (!!wide && !fit)
              }
              onClick={regenerate}
            >
              {free ? "저장된 결과 다시 검사" : redraw ? "같은 문구로 다시 만들기" : words.run}
            </button>
          ) : service ? null : (
            <p className={s.help}>
              {replay
                ? "이 글자로 저장된 결과가 없습니다."
                : check.objectSlot.used
                  ? "이 객체의 승인 1회를 이미 사용했습니다."
                  : "승인량이 0입니다. " +
                    check.objectSlot.name +
                    "=1로 서버를 다시 시작해야 호출할 수 있습니다."}
            </p>
          )}
          {region && (
            <>
              <p className={s.help}>
                <b>영역 수정</b> · 예상 비용 {editCosts.region.label} · 별도 승인
                1회
                <br />
                포스터 이미지의 가격 자리만 다시 그립니다. 결과는 독립 객체가
                아니라서 가격만 옮기거나 숨길 수 없습니다.
                {!check.regionSlot.ready &&
                  (check.regionSlot.used
                    ? " 승인 1회를 이미 사용했습니다."
                    : " 현재 승인량은 0입니다(" +
                      check.regionSlot.name +
                      ").")}
              </p>
              <button
                className={s.secondary}
                onClick={() => onRegion(check.value, check.region!)}
              >
                영역 수정 화면으로 이동
              </button>
            </>
          )}
        </>
      )}
    </fieldset>
  )
}
