// 화면에서 온 입력 검사. ⚠️ 서버 코드에서만 import 하세요.
import { interpret } from "../brief.mjs"
import { hasSubject } from "../reader.mjs"
import sharp from "sharp"

// Vercel 이 받는 요청은 4.5MB 까지입니다. 화면에서 사진을 미리 줄여 보냅니다.
export const MAX_BODY_BYTES = 4_300_000

export class InputError extends Error {}

/** 편집 요청처럼 짧은 JSON 본문. 모양이 다르면 거절합니다. */
export async function readSmallJson(request: Request): Promise<Record<string, unknown>> {
  const length = Number(request.headers.get("content-length"))
  if (!length || length > 20_000) throw new InputError("요청 내용을 확인해 주세요.")
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new InputError("요청 내용을 확인해 주세요.")
  return body as Record<string, unknown>
}

export type CreativeInput = { key: string; memo: string; copy: string; photo: string | null; logo: string | null }

/** "생딸기라떼 6500원"처럼 상품명과 가격이 분명한 메모는 그대로 표시 문구로 씁니다. 개발 화면과 같은 규칙입니다. */
export function literalCopy(memo: string) {
  const m = /^(신메뉴\s+)?([^\d,.!?\n]{1,32}?)\s+([1-9]\d{0,6}|[1-9]\d{0,2}(?:,\d{3}){1,2})\s*원(?:\s|[.,!]|$)/u.exec(memo)
  if (
    !m ||
    /할인|증정|기간|특가|세트 구매|\d+원.*\d+원|[%]/.test(memo) ||
    /[은는이가을를도] |우리 |가격|출시/.test(m[2])
  )
    return ""
  return [m[1]?.trim(), m[2].trim(), Number(m[3].replace(/,/g, "")).toLocaleString("ko-KR") + "원"]
    .filter(Boolean)
    .join("\n")
}

async function image(value: FormDataEntryValue | null) {
  if (value === null || typeof value === "string" || !value.size) return null
  try {
    const picture = sharp(Buffer.from(await value.arrayBuffer()), { limitInputPixels: 24_000_000 })
    const { format, pages = 1 } = await picture.metadata()
    if (!["png", "jpeg", "webp"].includes(format ?? "") || pages > 1) throw new Error()
    // 회전 정보를 적용하고, 위치 같은 사진 속 정보는 지웁니다.
    const png = await picture
      .rotate()
      .resize(1400, 1400, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer()
    return "data:image/png;base64," + png.toString("base64")
  } catch {
    throw new InputError("사진을 읽지 못했어요. JPG, PNG, WebP 사진으로 바꿔 주세요.")
  }
}

/** reader: "ai"면 비어 있는 문구 칸을 막지 않고 copy를 빈 글로 넘깁니다. 기획 AI가 문구를 고릅니다. */
export async function readInput(request: Request, legacy = false, reader: "ai" | "rules" = "rules"): Promise<CreativeInput> {
  const length = Number(request.headers.get("content-length"))
  if (!length || length > MAX_BODY_BYTES) throw new InputError("사진 용량이 너무 커요. 더 작은 사진으로 바꿔 주세요.")
  let form: FormData
  try {
    form = await request.formData()
  } catch {
    throw new InputError("요청 내용을 읽지 못했어요. 다시 시도해 주세요.")
  }
  const text = (name: string) => {
    const value = form.get(name)
    return typeof value === "string" ? value.normalize("NFC").replace(/\r\n?/g, "\n").trim() : ""
  }
  const memo = text("memo")
  const written = text("copy")
  if (!memo) throw new InputError("홍보할 메뉴와 가격(선택)을 적어 주세요.")
  if (memo.length > 2000 || written.length > 400) throw new InputError("내용이 너무 길어요. 조금 줄여 주세요.")
  if (text("consent") !== "yes") throw new InputError("자료 사용과 외부 전송에 동의해 주세요.")
  let copy = written
  if (legacy) {
    copy ||= literalCopy(memo)
    if (!copy && /할인|증정|특가|기간|%|\d+원[\s\S]*\d+원/.test(memo))
      throw new InputError("가격이 여러 개이거나 행사 조건이 있어요. ‘포스터에 꼭 넣을 문구’에 한 줄씩 적어 주세요.")
  } else if (reader === "ai" && !written) {
    if (!hasSubject(memo)) throw new InputError("어떤 메뉴나 가게를 알릴지 적어 주세요. 예: 생딸기라떼 6500원")
  } else {
    const brief = interpret(memo, written)
    if (brief.error !== undefined) throw new InputError(brief.error)
    copy = brief.lines.join("\n")
  }
  return { key: text("key"), memo, copy, photo: await image(form.get("photo")), logo: await image(form.get("logo")) }
}
