// Phase 11C 개발용 실행 도구. 한 번에 포스터 1장, Helium 1회 + NB3 1회, 자동 재시도 없음.
import { existsSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { ensure, loadSettings, StudioError } from "./transport.mjs"
import { campaign } from "./campaign.mjs"
import { experiment } from "./phase11Slots.mjs"
import { literalCopy, reserve } from "./previewServer.mjs"
import { checkPrice, priceLine, recordPrice } from "./priceCheck.mjs"

export const cases = {
  latte: "생딸기라떼 6500원 홍보 포스터 만들어 줘.",
  tteokbokki: "떡볶이 5500원 포스터 만들어 줘.",
  croissant: "크루아상 4200원 포스터 만들어 줘.",
  naengmyeon: "물냉면 9000원 포스터 만들어 줘.",
}
export async function runCase({ id, approved, fal, send = fetch, print = console.log }) {
  const trial = experiment()
  ensure(trial, "CLICK_P11_RUN을 after나 after-2처럼 설정해 주세요.")
  ensure(Object.hasOwn(cases, id), "메뉴는 " + Object.keys(cases).join(", ") + " 중에서 골라 주세요.")
  const [name, max] = trial.limit("generate")
  const limit = Number(process.env[name]) || 0
  const used = existsSync(trial.root)
    ? readdirSync(trial.root).filter((file) => /^generate\d+\.lock$/.test(file)).length
    : 0
  print("실험 " + trial.run + " · " + cases[id])
  print("승인 " + used + "/" + limit + "장 사용 (최대 " + max + ") · 이번 1장 예상 약 US$0.13–0.16")
  if (!approved) {
    print("아직 호출하지 않았습니다. 실제로 만들려면 끝에 --approve-one을 붙이세요.")
    return { usage: null }
  }
  ensure(fal, ".env.local에 FAL_KEY가 필요합니다.")
  const memo = cases[id],
    copy = literalCopy(memo),
    usage = { llmCalls: 0, imageCalls: 0, layerCalls: 0 }
  // /creative 화면과 같은 키를 써서 나중에 저장본을 열 수 있습니다.
  const save = reserve("generate", JSON.stringify([memo, copy, null, null]))
  let step = "준비"
  try {
    const image = await campaign({
      config: { provider: "fal-openrouter", model: "google/gemini-helium", fal },
      memo,
      copy,
      photo: null,
      logo: null,
      usage,
      save,
      send,
      stage: (label) => print("… " + (step = label)),
    })
    save("result.png", image)
    print("성공 · " + join(save.folder, "result.png"))
    const price = await checkPrice(image, copy)
    recordPrice(save, price)
    print("가격 검사 " + priceLine(price) + " (자동으로 다시 만들지 않음)")
    return { usage, folder: save.folder, price }
  } catch (error) {
    print("실패 · " + step + " · 자동으로 다시 시도하지 않습니다. 기록: " + save.folder)
    throw error
  } finally {
    save("usage.json", usage)
    const known = [usage.falLlmCostUSD, usage.falCostUSD].filter(Number.isFinite)
    print("호출 Helium " + usage.llmCalls + "회, 이미지 " + usage.imageCalls + "회 · 공급자 보고 비용 " +
      (known.length ? "US$" + known.reduce((a, b) => a + b, 0).toFixed(4) : "미확인"))
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await runCase({
      id: process.argv[2],
      approved: process.argv.includes("--approve-one"),
      fal: loadSettings().fal,
    })
  } catch (error) {
    console.error(error instanceof StudioError ? error.message : "실행 실패 · 저장된 기록을 확인하세요.")
    process.exitCode = 1
  }
}
