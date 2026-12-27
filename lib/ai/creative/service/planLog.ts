// 기획 검사 실패 이유를 서버 로그용 짧은 분류로 바꿉니다. ⚠️ 서버 코드에서만 import 하세요.
//
// 사용자 입력, 포스터 문구, AI 원문이 섞이지 않도록 아래 목록에 있는 분류와 검사어(영어)만 내보냅니다.

const labels = new Map(Object.entries({
  "상품 구성·품질은 사용자 확정 사실에서만 전달": "composition",
  "확정 사실과 중복되어 원문을 별도 사실 구역에 한 번만 전달": "repeated-facts",
  "추가 문구": "extra-copy",
  "미확인 사실 또는 문구": "unverified",
  "핵심 디자인 지시 누락": "missing-direction",
  "선정 아이디어 손실": "lost-idea",
  "요청 없는 고정 배치": "fixed-layout",
  "문구 또는 목록 확인 필요": "copy-or-list",
  "후보 비교 또는 기획 누락": "missing-plan",
  "기획 형식 오류": "format",
  "미확인 상품 사실": "product-claim",
  "입력 예산 초과": "too-long",
  "가격 없는 요청": "no-price",
  "fallback": "fallback",
  "표시 문구를 직접 지정해 주세요.": "title-or-price",
}))
// 걸린 단어까지 남겨도 되는 분류. hidden-copy 는 포스터 문구일 수 있어 분류만 남깁니다.
const withWord = new Set([
  "season", "ingredients", "taste", "temperature", "promotion", "origin-or-quality", "people", "composition", "unverified",
])

function short(issue: string) {
  const label = labels.get(issue)
  if (label) return label
  const [category, word = ""] = issue.split(/:(.*)/s)
  if (category === "hidden-copy") return category
  if (!withWord.has(category)) return "other"
  // 한글, 숫자, 농장 이름처럼 고유명사가 섞일 수 있는 말은 분류만 남깁니다.
  return /^[a-z][a-z -]{0,29}$/i.test(word) && !/^from /i.test(word) ? category + ":" + word.toLowerCase() : category
}

export function planFailureReasons(review: unknown, message: string) {
  const { issues = [], flags = [], dropped = [] } = (review ?? {}) as { issues?: string[]; flags?: string[]; dropped?: string[] }
  const found = [...dropped, ...issues, ...flags]
  const all = [...new Set((message && !issues.length ? [message] : found).map(short))]
  // "unverified:offer"가 있으면 "unverified"는 군더더기입니다.
  const reasons = all.filter((reason) => !all.some((other) => other.startsWith(reason + ":")))
  return reasons.slice(0, 12).join(", ")
}
