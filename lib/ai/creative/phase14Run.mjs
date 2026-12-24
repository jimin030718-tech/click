import {
  rmdirSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  copyFileSync,
  readdirSync,
} from "node:fs"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { campaign } from "./campaign.mjs"
import {
  ensure,
  imageRequest,
  loadSettings,
  StudioError,
} from "./transport.mjs"
import { checkPrice, recordPrice } from "./priceCheck.mjs"
import { cards } from "./phase14Cards.mjs"
import sharp from "sharp"
const root = fileURLToPath(new URL("../../../.tmp-phase14/", import.meta.url))
export const menus = {
  latte: "생딸기라떼 6500원",
  tteokbokki: "떡볶이 5500원",
  croissant: "크루아상 4200원",
  naengmyeon: "물냉면 9000원",
}
const first = ["latte", "tteokbokki"]
const read = (p) => JSON.parse(readFileSync(p, "utf8"))
export function budget(dir, ids, pending) {
  let spent = 0
  for (const id of ids)
    for (const mode of ["B", "C"]) {
      const folder = join(dir, id, mode)
      if (!existsSync(folder)) continue
      const u = read(join(folder, "usage.json"))
      if (folder === pending) {
        ensure(u.llmCalls === 1 && u.imageCalls === 0 &&
          Number.isFinite(u.falLlmCostUSD) && u.falLlmCostUSD >= 0 &&
          read(join(folder,"review.json")).accepted === false,
          "미생성 기획만 검토할 수 있습니다")
        continue
      }
      ensure(
        u.llmCalls === 1 &&
          u.imageCalls === 1 &&
          [u.falLlmCostUSD, u.falCostUSD].every(
            (n) => Number.isFinite(n) && n >= 0,
          ),
        "이전 실행 비용 확인 필요",
      )
      spent += u.falLlmCostUSD + u.falCostUSD
    }
  ensure(spent <= 0.75, "잔여 예산 부족")
  return spent
}
async function compare(id, copy) {
  const dir = join(root, id)
  mkdirSync(dir, { recursive: true })
  const prev = join(root, "..", ".tmp-phase9")
  const a = join(dir, "A.png")
  if (!existsSync(a) && existsSync(prev))
    for (const d of readdirSync(prev).filter((d) =>
      d.startsWith("generate-"),
    )) {
      const review = join(prev, d, "review.json")
      const file = join(prev, d, "result.png")
      if (
        existsSync(review) &&
        existsSync(file) &&
        read(review).final?.copy.replaceAll(",", "") === copy
      ) {
        copyFileSync(file, a, 1)
        writeFileSync(join(dir, "source.txt"), "Phase 9 / " + d)
        break
      }
    }
  const layers = []
  for (const [i, p] of [
    a,
    join(dir, "B", "result.png"),
    join(dir, "C", "result.png"),
  ].entries()) {
    const label = "ABC"[i] + (existsSync(p) ? "" : " —")
    layers.push({
      input: Buffer.from(
        `<svg width="600" height="60"><text x="20" y="42" font-size="32">${label}</text></svg>`,
      ),
      left: i * 600,
      top: 0,
    })
    if (existsSync(p))
      layers.push({
        input: await sharp(p)
          .resize(600, 800, { fit: "contain" })
          .png()
          .toBuffer(),
        left: i * 600,
        top: 60,
      })
  }
  await sharp({
    create: { width: 1800, height: 860, channels: 3, background: "#eeeeee" },
  })
    .composite(layers)
    .png()
    .toFile(join(dir, "comparison.png"))
}
async function run(id, mode, flag, reviewed) {
  ensure(!reviewed || reviewed === "--reviewed-plan")
  ensure(
    Object.hasOwn(menus, id) && ["B", "C"].includes(mode),
    "메뉴 또는 모드 오류",
  )
  const memo = menus[id],
    copy = memo.replace(" ", "\n")
  await compare(id, copy)
  if (!flag) return console.log(memo, mode, "비교판 준비 · 호출 없음")
  const initial = first.includes(id)
  ensure(
    flag === (initial ? "--approve-one" : "--approve-followup-one"),
    "해당 차수 승인 필요",
  )
  const { fal } = loadSettings()
  ensure(fal, "fal 설정 필요")
  const folder = join(root, id, mode)
  const usage = { llmCalls: 0, imageCalls: 0, layerCalls: 0 }
  const save = (name, data) =>
    writeFileSync(
      join(folder, name),
      Buffer.isBuffer(data) ? data : JSON.stringify(data, null, 2),
    )
  save.folder = folder
  // 폴더 생성은 원자적이다. 실패 또는 비용 미확인 시 같은 차수의 추가 실행도 막는다.
  const lock = join(root, "running")
  mkdirSync(lock)
  try {
    const spent = budget(
      root,
      Object.keys(menus).filter((k) => first.includes(k) === initial),
      reviewed ? folder : undefined,
    )
    let recovered
    if (reviewed) {
      const original = read(join(folder,"direction.json")).brief
      const edits = read(join(folder,"reviewed.json"))
      const winner = original.concepts[original.winner - 1]
      for (const [key,value] of Object.entries(edits)) {
        ensure(["idea","medium","spatialMove"].includes(key) && typeof value === "string")
        winner[key] = value
      }
      recovered = JSON.stringify(original)
      Object.assign(usage,read(join(folder,"usage.json")))
      ensure(spent + usage.falLlmCostUSD <= 0.8)
      for (const name of ["direction.json","review.json","usage.json"])
        copyFileSync(join(folder,name),join(folder,"initial-"+name),1)
    } else mkdirSync(folder)
    try {
      ensure(
        imageRequest("", null, { fullCanvas: true }).model ===
          "google/nano-banana-3",
      )
      const image = await campaign({
        config: { fal, keepRequests: false },
        memo,
        copy,
        experiment14: mode,
        recovered,
        usage,
        save,
        stage: console.log,
        beforeImage14: () =>
          ensure(
            usage.llmCalls === 1 &&
              Number.isFinite(usage.falLlmCostUSD) &&
              spent + usage.falLlmCostUSD <= 0.8,
            "기획 비용 확인 필요",
          ),
      })
      save("result.png", image)
      const ids = read(join(folder, "review.json")).references
      save(
        "cards.json",
        cards.filter((c) => ids.includes(c.id)),
      )
      recordPrice(save, await checkPrice(image, copy))
      await compare(id, copy)
    } finally {
      save("usage.json", usage)
      console.log(
        usage.llmCalls,
        usage.imageCalls,
        usage.falLlmCostUSD,
        usage.falCostUSD,
      )
    }
  } finally {
    rmdirSync(lock)
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    await run(...process.argv.slice(2))
  } catch (e) {
    console.error(
      e instanceof StudioError
        ? e.message
        : "실험 중단 · 중복 실행 또는 기록 확인 필요",
    )
    process.exitCode = 1
  }
}
