"use client"
// 가격 객체 전용 패널: 무료 사전 검사 → 예상 비용 확인 → 승인 1회 호출. 자동 재시도나 A→B 자동 전환은 없습니다.
import { useState } from "react"
import { editCosts } from "./costs"
import type { Rect } from "./PosterCanvas"
import s from "./poster.module.css"

type Slot = { name: string; used: boolean; ready: boolean }
type Check = {
  price: string
  previous: string | null
  region: Rect
  ghost: { verdict: "clear" | "suspected" | "unknown" }
  hidden: string
  saved: boolean
  objectSlot: Slot
  regionSlot: Slot
}
export type PriceReport = {
  previous: string | null
  price: string
  changedOutside: number
  ghost: Check["ghost"]
  text: { status: "match" | "human"; text: string; message: string }
  warnings: string[]
  reused: boolean
}
export type Send = (
  action: string,
  fields: Record<string, string>,
) => Promise<any>

export function PriceReportView({ report }: { report: PriceReport }) {
  return (
    <ul className={s.report}>
      <li>
        {report.previous ? report.previous + " → " : ""}
        {report.price}
      </li>
      <li>
        가격 자리 밖에서 바뀐 픽셀: {report.changedOutside.toLocaleString()}개
      </li>
      <li>
        글자 인식: {report.text.message}
        {report.text.text && " (읽은 글자: " + report.text.text + ")"}
      </li>
      {report.warnings.map((warning) => (
        <li key={warning}>{warning}</li>
      ))}
      {report.reused && <li>저장된 결과를 다시 검사했습니다. 추가 호출 0회</li>}
    </ul>
  )
}

export default function PricePanel({
  send,
  scene,
  locked,
  replay,
  onBusy,
  onError,
  onResult,
  onRegion,
}: {
  send: Send
  scene: () => string
  locked: boolean
  replay: boolean
  onBusy: (busy: boolean) => void
  onError: (message: string) => void
  onResult: (candidate: string, report: PriceReport) => void
  onRegion: (price: string, rect: Rect) => void
}) {
  const [price, write] = useState(""),
    [check, setCheck] = useState<Check>(),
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
  const inspect = () =>
    call(async () => {
      agree(false)
      confirmClean(false)
      setCheck((await send("priceCheck", { price, consent: "" })).check)
    })
  const regenerate = () =>
    call(async () => {
      agree(false)
      try {
        const result = await send("price", {
          price: check!.price,
          scene: scene(),
          ghostConfirmed: clean ? "yes" : "",
        })
        onResult(result.candidate, result.report)
      } catch (e) {
        // 실패해도 승인은 이미 쓰였을 수 있으므로 남은 횟수를 다시 읽습니다. 유료 호출은 반복하지 않습니다.
        const next = await send("priceCheck", { price, consent: "" }).catch(
          () => null,
        )
        if (next) setCheck(next.check)
        throw e
      }
    })
  const ghost = check && check.ghost.verdict !== "clear"
  const free = check?.saved
  const possible = !!check && (free || (!replay && check.objectSlot.ready))
  // 경로 B는 잔상이 있거나 가격 객체 승인을 이미 쓴 뒤에만 보여 줍니다.
  const region = !!check && !replay && (ghost || check.objectSlot.used)
  return (
    <fieldset disabled={locked}>
      <label className={s.label}>
        새 가격
        <input
          className={s.text}
          value={price}
          inputMode="numeric"
          maxLength={14}
          placeholder="예) 8,500원"
          onChange={(e) => {
            write(e.target.value)
            setCheck(undefined)
          }}
        />
      </label>
      {!check ? (
        <button
          className={s.secondary}
          disabled={!price.trim()}
          onClick={inspect}
        >
          무료 사전 검사 · 예상 비용 보기
        </button>
      ) : (
        <>
          <p className={s.help}>
            <b>가격 객체 재생성</b> · {check.previous && check.previous + " → "}
            {check.price}
            <br />
            {free
              ? "저장된 결과가 있어 추가 비용이 없습니다."
              : "예상 비용 " +
                editCosts.price.label +
                " · 1회 · 실제 금액은 호출 후 기록됩니다."}
          </p>
          <img
            className={s.proof}
            src={check.hidden}
            alt="가격을 숨긴 자리"
          />
          <p className={s.help}>
            {ghost
              ? "가격을 숨긴 자리에 이전 글자가 남아 있을 수 있어요. 위 그림을 확인해 주세요."
              : "가격을 숨긴 자리입니다. 자동 검사에서 잔상을 찾지 못했어요."}
          </p>
          {possible && ghost && (
            <label className={s.agree}>
              <input
                type="checkbox"
                checked={clean}
                onChange={(e) => confirmClean(e.target.checked)}
              />
              직접 확인했고 이전 가격의 흔적이 없습니다.
            </label>
          )}
          {possible && !free && (
            <label className={s.agree}>
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => agree(e.target.checked)}
              />
              가격 이미지의 fal 전송, 로컬 저장과 유료 수정 1회에 동의합니다.
            </label>
          )}
          {possible ? (
            <button
              className={s.primary}
              disabled={(!free && !consent) || (!!ghost && !clean)}
              onClick={regenerate}
            >
              {free ? "저장된 결과 다시 검사" : "가격만 다시 만들기"}
            </button>
          ) : (
            <p className={s.help}>
              {replay
                ? "이 가격으로 저장된 결과가 없습니다."
                : check.objectSlot.used
                  ? "가격 객체 승인 1회를 이미 사용했습니다."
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
                onClick={() => onRegion(check.price, check.region)}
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
