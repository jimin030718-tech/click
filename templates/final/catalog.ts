import source0 from "./source/경민_A형_대각선.json" with { type: "json" }
import source1 from "./source/경민_A형_정중앙.json" with { type: "json" }
import source2 from "./source/경민_A형_화면_밖_확장형.json" with { type: "json" }
import source3 from "./source/경민_B형_겹친_사진_왼쪽_글형.json" with { type: "json" }
import source4 from "./source/경민_B형_사진_2분할_세부_정보형.json" with { type: "json" }
import source5 from "./source/경민_B형_확대사진_오른쪽_글형.json" with { type: "json" }
import source6 from "./source/경민_C형_기본_사진_확대사진.json" with { type: "json" }
import source7 from "./source/경민_C형_대각_크롭_오른쪽_글.json" with { type: "json" }
import source8 from "./source/경민_C형_위아래_사진_중앙_제목.json" with { type: "json" }
import source9 from "./source/한솔_a-1.json" with { type: "json" }
import source10 from "./source/한솔_a-2.json" with { type: "json" }
import source11 from "./source/한솔_a-3.json" with { type: "json" }
import source12 from "./source/한솔_b-1.json" with { type: "json" }
import source13 from "./source/한솔_b-2.json" with { type: "json" }
import source14 from "./source/한솔_c-1.json" with { type: "json" }
import source15 from "./source/한솔_c-2.json" with { type: "json" }
import { parsePosterTemplate } from "./parsePosterTemplate"

// Stable application IDs, independent of Figma IDs, filenames and categories.
const sources = [
  ["km-a-diagonal", source0],
  ["km-a-centered", source1],
  ["km-a-extended", source2],
  ["km-b-overlapping", source3],
  ["km-b-split", source4],
  ["km-b-detail", source5],
  ["km-c-main-detail", source6],
  ["km-c-diagonal", source7],
  ["km-c-stacked", source8],
  ["hs-a-1", source9],
  ["hs-a-2", source10],
  ["hs-a-3", source11],
  ["hs-b-1", source12],
  ["hs-b-2", source13],
  ["hs-c-1", source14],
  ["hs-c-2", source15],
] as const

export const finalPosterTemplates = sources.map(([id, source]) => parsePosterTemplate(id, source))
const byId = new Map(finalPosterTemplates.map((template) => [template.id, template]))

export function getFinalPosterTemplate(id: string) {
  return byId.get(id)
}
