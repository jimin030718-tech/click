// Development CLI: one relaxed aesthetic experiment. At most 1 Helium + 1 image call, no retries.
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { createLive } from "./live.mjs"
import { ensure, loadSettings, StudioError } from "./transport.mjs"
import { repoRoot } from "./aesthetic.mjs"

// Not a cap: past fal usage (Helium ≈ US$0.01–0.03, Nano Banana 3 2K ≈ US$0.08–0.15).
export const estimate = "예상 비용 약 US$0.09–0.18 (Helium 기획 1회 + Nano Banana 3 2K 이미지 1회, 상한 보장 아님)"

export function readArgs(argv) {
  const args = argv.slice(2)
  const value = (name) => {
    const i = args.indexOf(name)
    return i >= 0 ? args[i + 1] : undefined
  }
  ensure(args.includes("--approve-one"), "--approve-one 옵션이 필요합니다.")
  const file = value("--memo-file")
  const memo = (file ? readFileSync(file, "utf8") : value("--memo") ?? "").replace(/^\uFEFF/, "").trim()
  ensure(memo && memo.length <= 5000, "--memo-file 또는 --memo로 메모를 넣어 주세요.")
  return { memo }
}

export async function runOnce(settings, memo, { send = fetch, print = console.log } = {}) {
  ensure(settings.checkMode === "relaxed", "CLICK_CHECK_MODE=relaxed 환경 변수가 필요합니다.")
  ensure(settings.mode === "live" && settings.fal, "CLICK_AI_MODE=live와 .env.local의 FAL_KEY가 필요합니다.")
  ensure(
    settings.llmLimit >= 1 && settings.imageLimit >= 1,
    "CLICK_APPROVED_LLM_CALLS=1, CLICK_APPROVED_IMAGE_CALLS=1로 이번 1회를 승인해 주세요.",
  )
  // Hard cap for this process regardless of the environment: 1 + 1, no layer split.
  const live = createLive({ ...settings, llmLimit: 1, imageLimit: 1, layerLimit: 0 }, { send })
  print("메모 · " + memo)
  print("호출 한도 · Gemini(Helium) 1회 + 이미지 1회 · 재시도 없음")
  print(estimate)
  let outcome
  try {
    outcome = await live.run(
      { action: "generate", memo, docs: [], files: [], consent: true, rights: true },
      (message) => print("… " + message),
    )
  } catch (error) {
    outcome = { error: error.message, usage: error.usage, warnings: error.warnings, aesthetic: error.aesthetic }
  }
  const u = outcome.usage || {}
  print("결과 · " + (outcome.error ? "실패 · " + outcome.error : outcome.question ? "질문 · " + outcome.question : "성공"))
  print("실제 호출 · Gemini " + (u.llmCalls ?? 0) + "회 · 이미지 " + (u.imageCalls ?? 0) + "회")
  print("공급자 보고 비용 · " + (u.actualCostUSD == null ? "미확인 (fal 사용 내역 확인)" : "US$" + u.actualCostUSD.toFixed(6)))
  for (const w of outcome.warnings || [])
    print("경고 · " + w.rule + (w.detail ? " (" + w.detail + ")" : "") + " · " + (w.words || []).join(", "))
  const folder = outcome.aesthetic?.folder
  if (folder) {
    print("결과 폴더 · " + join(repoRoot, folder))
    if (outcome.aesthetic.files?.includes("poster.png")) print("포스터 PNG · " + join(repoRoot, folder, "poster.png"))
  }
  return outcome
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { memo } = readArgs(process.argv)
    const outcome = await runOnce(loadSettings(), memo)
    if (outcome.error || outcome.question) process.exitCode = 1
  } catch (error) {
    console.error(error instanceof StudioError ? error.message : "실행 준비 실패 · 옵션과 메모 파일을 확인하세요.")
    process.exitCode = 1
  }
}
