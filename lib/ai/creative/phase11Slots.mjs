// Phase 11C 비교 실험 전용 저장 공간과 승인 횟수. 실험 이름마다 폴더, 잠금 파일, 저장 결과가 따로입니다.
// CLICK_P11_RUN: before, after 또는 뒤에 이름을 붙인 after-2 같은 값. 비어 있으면 기존 동작과 같습니다.
import { join } from "node:path"
import { ensure } from "./transport.mjs"

const limits = {
  generate: ["CLICK_P11_GENERATE", 4],
  split: ["CLICK_P11_SPLIT", 1],
}
export function experiment(env = process.env) {
  const run = String(env.CLICK_P11_RUN || "").trim()
  if (!run) return null
  ensure(
    /^(?:before|after)(?:-[a-z0-9]{1,16})?$/.test(run),
    "CLICK_P11_RUN은 before, after 또는 after-2처럼 적어 주세요.",
  )
  return {
    run,
    before: run.startsWith("before"),
    root: join(process.cwd(), ".tmp-phase11", run),
    // 목록에 없는 작업(기존 부분 수정)은 실험 공간에서 허용하지 않습니다.
    limit: (kind) => limits[kind] ?? ["CLICK_P11_NONE", 0],
  }
}
// 개선 전은 0a6e6e6의 기획·검사기·프롬프트 사본을 그대로 씁니다.
export const campaignFor = async (trial) =>
  trial?.before
    ? (await import("./before11/campaign.mjs")).campaign
    : (await import("./campaign.mjs")).campaign
