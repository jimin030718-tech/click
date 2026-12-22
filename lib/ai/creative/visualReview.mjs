// Local review only. Never send the reference library to a provider.
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
export const criteria = {
  product: "상품의 질감과 양, 재료, 포장이 원본과 일치하고 먹음직스러운가?",
  palette: "식재료의 색이 자연스럽고 배경과 강조색이 주문 의도에 맞는가?",
  hierarchy: "3초 안에 목적과 상품을 파악하고 가격 및 조건을 찾을 수 있는가?",
  space: "재단 경계와 글자 주변에 여백이 있고 장식이 정보를 가리지 않는가?",
  typography:
    "한글 획과 자간, 줄바꿈이 자연스럽고 가격과 단위가 함께 읽히는가?",
  composition:
    "시선이 상품에서 핵심 정보로 이어지고 구도가 해당 요청에 어울리는가?",
}
export function reviewSheets(sets) {
  const ids = new Set()
  return sets.flatMap((set) => {
    if (!Array.isArray(set.cases) || !set.cases.length)
      throw Error("cases 배열 필요")
    return set.cases.map(({ id, input, expected, visual = {} }) => {
      if (
        !id ||
        ids.has(id) ||
        !input?.memo ||
        !expected?.goal ||
        Object.keys(visual).some(
          (key) =>
            !Object.hasOwn(criteria, key) || typeof visual[key] !== "string",
        )
      )
        throw Error("중복 ID 또는 사례 형식 오류")
      ids.add(id)
      return {
        id,
        goal: expected.goal,
        firstRead: expected.firstRead,
        checks: Object.entries(criteria).map(([key, question]) => ({
          key,
          question,
          target: visual[key] ?? null,
          score: null,
          evidence: "",
        })),
        factsVerified: null,
        editableKorean: null,
        cropVerified: null,
      }
    })
  })
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const files = process.argv.slice(2)
  if (!files.length) throw Error("검수용 JSON 파일을 지정하세요.")
  console.log(
    JSON.stringify(
      reviewSheets(
        files.map((file) =>
          JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")),
        ),
      ),
      null,
      2,
    ),
  )
}
