"use client"

// "말로 고치기": 완성 화면에서 고칠 내용을 적는 칸과, 고친 뒤 고르는 버튼
import { changeStages, type Job } from "./studioClient"
import s from "./poster.module.css"

export type Wish = { text: string; agreed: boolean }

export function ChangeForm({
  wish,
  setWish,
  send,
  running,
  job,
  blocked,
  left,
  children,
}: {
  wish: Wish
  setWish: (wish: Wish) => void
  send: (request: string) => void
  running: boolean
  /** 접수된 작업. 접수하기 전이면 없음 */
  job?: Job
  /** 지금 고칠 수 없는 이유 */
  blocked: string
  left: string
  children?: React.ReactNode
}) {
  const request = wish.text.trim()
  return (
    <form
      className={s.finish}
      aria-label="말로 고치기"
      onSubmit={(e) => {
        e.preventDefault()
        if (!running && !blocked && wish.agreed && request.length >= 2) send(request)
      }}
    >
      <label className={s.label} htmlFor="change-wish">
        말로 고치기
      </label>
      <textarea
        id="change-wish"
        className={s.text}
        rows={3}
        maxLength={200}
        disabled={running}
        value={wish.text}
        placeholder="라떼 옆에 딸기 두 개를 놓아 주세요"
        onChange={(e) => setWish({ ...wish, text: e.target.value })}
      />
      <p className={s.help}>
        고친 그림은 새 포스터로 저장돼요. 지금 포스터는 그대로예요. 글자와 가격은 세부 편집에서 바꿔 주세요.
      </p>
      <label className={s.agree}>
        <input
          type="checkbox"
          disabled={running}
          checked={wish.agreed}
          onChange={(e) => setWish({ ...wish, agreed: e.target.checked })}
        />
        <span>포스터와 적은 내용을 외부 AI 서비스(fal)로 보내는 것에 동의해요.</span>
      </label>
      {!running && children}
      <button className={s.primary} disabled={running || !!blocked || !wish.agreed || request.length < 2}>
        {running ? "고치는 중" : "이렇게 고치기"}
      </button>
      {running ? (
        <div role="status" className={s.busy}>
          <span>
            {(job && changeStages[job.status]) || changeStages.reserved}
            <br />
            {job ? "보통 1~2분 걸려요. 화면을 닫았다면 1시간 안에 다시 열어 주세요." : "잠시만 이 화면을 열어 두세요."}
          </span>
        </div>
      ) : (
        <p className={s.note}>{blocked || left}</p>
      )}
    </form>
  )
}

export function ChangeDone({
  keep,
  again,
  back,
  blocked,
  gone,
}: {
  keep: () => void
  again: () => void
  back: () => void
  blocked: string
  /** 원래 포스터가 지워졌음 */
  gone: boolean
}) {
  return (
    <>
      <p className={s.help}>고친 그림을 새 포스터로 저장했어요. 바뀐 부분을 확대해서 확인해 주세요.</p>
      <button className={s.primary} onClick={keep}>
        이걸로 할게요
      </button>
      <button className={s.secondary} disabled={gone || !!blocked} onClick={again}>
        다시 만들기
      </button>
      <p className={s.help}>
        {gone
          ? "원래 포스터가 지워져서 다시 만들 수 없어요."
          : blocked || "다시 만들면 같은 내용을 외부 AI(fal)로 한 번 더 보내고, 오늘 만들기 횟수를 1번 더 써요."}
      </p>
      <button className={s.secondary} disabled={gone} onClick={back}>
        원래 포스터로
      </button>
      <p className={s.help}>원래 포스터를 열어도 고친 포스터는 지워지지 않아요.</p>
    </>
  )
}
