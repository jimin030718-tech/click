"use client"

// 2단계 정보 입력: "내 가게 정보 불러오기" 버튼 (C 담당) — 핵심 문구 칸 위에 있어요.
// 내 정보에 저장된 가게 정보를 비어 있는 칸에만 채워 넣습니다. (이미 쓴 내용은 덮어쓰지 않아요)
//   가게 이름 → 가게 이름 칸
//   주소      → 장소 칸 (할인/프로모션처럼 그 칸이 '가격'인 템플릿은 제외)
//   전화·인스타 → 추가 안내 칸
//   로고      → 브랜드 로고 칸 (로고를 아직 안 골랐고 '로고 없음'이 아닐 때)
// 자동 저장(기억하기)은 RememberBusinessInfo.tsx 에 있어요.
import { useState, useTransition } from "react"
import { getMyBusinessInfo } from "@/lib/db/actions"
import { rememberUploaded } from "@/lib/upload/uploadImage"
import type { BusinessInfo } from "@/lib/db/types"
import styles from "./LoadBusinessInfo.module.css"

type FormKey = "brandName" | "price" | "info"

/** 채울 수 있는 정보 종류. 최종 템플릿처럼 맞는 칸이 없는 정보는 빼고 넘깁니다. */
export type FillableInfo = "brandName" | "address" | "contact" | "logo"

type Props = {
  form: Record<FormKey, string>
  updateForm: (key: FormKey, value: string) => void
  placeFieldLabel: string
  logoPreview: string
  setLogoPreview: (value: string) => void
  skipLogo: boolean
  /** 채워도 되는 정보 (안 넘기면 전부 = 예전 템플릿과 같음) */
  fillable?: readonly FillableInfo[]
}

const ALL_FILLABLE: readonly FillableInfo[] = ["brandName", "address", "contact", "logo"]

// 저장된 로고 주소 → 미리보기용 data URL (편집기·내보내기가 지금처럼 동작하도록)
async function logoToDataUrl(url: string) {
  try {
    const blob = await (await fetch(url)).blob()
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
    rememberUploaded(dataUrl, url) // 이미 올린 로고라서 다시 올리지 않아요
    return dataUrl
  } catch {
    return url
  }
}

function contactLine(info: BusinessInfo) {
  const parts = [
    info.phone && `문의 ${info.phone}`,
    info.instagram && `인스타 @${info.instagram}`,
  ].filter(Boolean)
  return parts.join(" · ").slice(0, 80)
}

export default function LoadBusinessInfo({
  form,
  updateForm,
  placeFieldLabel,
  logoPreview,
  setLogoPreview,
  skipLogo,
  fillable = ALL_FILLABLE,
}: Props) {
  const can = (info: FillableInfo) => fillable.includes(info)
  const [message, setMessage] = useState<{ text: string; empty?: boolean } | null>(null)
  const [pending, startTransition] = useTransition()

  const load = () => {
    setMessage(null)
    startTransition(async () => {
      const saved = await getMyBusinessInfo().catch(() => null)
      if (!saved) {
        setMessage({ text: "아직 저장된 가게 정보가 없어요.", empty: true })
        return
      }

      const filled: string[] = []
      if (can("brandName") && saved.shopName && !form.brandName.trim()) {
        updateForm("brandName", saved.shopName)
        filled.push("가게 이름")
      }
      if (can("address") && saved.address && placeFieldLabel !== "가격" && !form.price.trim()) {
        updateForm("price", saved.address)
        filled.push("장소")
      }
      const contact = contactLine(saved)
      if (can("contact") && contact && !form.info.trim()) {
        updateForm("info", contact)
        filled.push("연락처")
      }
      if (can("logo") && saved.logoUrl && !logoPreview && !skipLogo) {
        setLogoPreview(await logoToDataUrl(saved.logoUrl))
        filled.push("로고")
      }

      setMessage({
        text:
          filled.length > 0
            ? `${filled.join(", ")}을(를) 채웠어요.`
            : "채울 빈칸이 없어요. 이미 입력한 내용은 그대로 둬요.",
      })
    })
  }

  return (
    <div className={styles.box}>
      <button type="button" className={styles.button} onClick={load} disabled={pending}>
        <span aria-hidden="true">🏪</span>
        {pending ? "불러오는 중…" : "내 가게 정보 불러오기"}
      </button>
      {message && (
        <p className={styles.message} role="status">
          {message.text}
          {message.empty && (
            // 새 탭으로 열어서 지금 입력 중인 내용이 사라지지 않게 합니다.
            <a href="/mypage" target="_blank" rel="noreferrer">
              내 정보에서 저장하기 ↗
            </a>
          )}
        </p>
      )}
    </div>
  )
}
