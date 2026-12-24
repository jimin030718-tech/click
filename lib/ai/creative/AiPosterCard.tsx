// /new 화면의 입구. 스위치가 켜지고 허용된 계정일 때만 app/new/page.tsx 가 그립니다.
import Link from "next/link"
import s from "./aiPosterCard.module.css"

export default function AiPosterCard() {
  return (
    <Link href="/creative" className={s.card}>
      <span>
        <strong>AI로 포스터 만들기</strong>
        <span>메뉴와 가격만 적으면 1~2분 안에 그려 드려요.</span>
      </span>
      <b aria-hidden="true">→</b>
    </Link>
  )
}
