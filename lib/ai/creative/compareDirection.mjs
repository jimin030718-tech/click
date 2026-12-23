import fs from "node:fs"
import sharp from "sharp"
import { campaign, uri } from "./campaign.mjs"
import { ensure } from "./transport.mjs"
import { join } from "node:path"
const cases = [
  ["latte", "딸기라떼 새로 출시했어. 가격은 6,500원이야.", "딸기라떼\n6,500원"],
  ["pasta", "사진 속 파스타 15,000원이야.", "파스타\n15,000원"],
  ["burger", "치즈버거 8,500원 포스터 만들어 줘.", "치즈버거\n8,500원"],
]
const [, , mode, approval] = process.argv
ensure(
  ["baseline", "studio", "vision"].includes(mode) &&
    approval === "--approved-one-pass" &&
    process.env.FAL_KEY,
  "승인 인자와 FAL_KEY 필요",
)
const resume = process.argv[4] === "--resume-unrendered"
const root = ".tmp-direction"
const config = { fal: process.env.FAL_KEY }
const photo = uri(
  await sharp("reference/테스트용 상품 사진.jpg")
    .rotate()
    .resize(1400, 1400, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer(),
)
await Promise.all(
  cases.map(async ([id, memo, copy]) => {
    const dir = join(root, id, mode)
    fs.mkdirSync(dir, { recursive: true })
    const save = (file, data) =>
      fs.writeFileSync(
        join(dir, resume ? "resumed-" + file : file),
        JSON.stringify(data, null, 2),
      )
    const source = id === "pasta" ? photo : undefined
    const usage = { llmCalls: 0, imageCalls: 0 }
    const start = Date.now()
    let recovered
    if (resume) {
      const load = (file) => JSON.parse(fs.readFileSync(join(dir, file)))
      if (
        mode === "vision" ||
        !fs.existsSync(join(dir, "usage.json")) ||
        load("usage.json").imageCalls !== 0 ||
        load("review.json").accepted !== false
      )
        return
      ensure(
        load("request.json").memo === memo &&
          load("request.json").copy === copy,
      )
      recovered = load("helium.json").text
      ensure(recovered)
    }
    fs.writeFileSync(
      join(dir, resume ? "resume.lock" : "once.lock"),
      String(start),
      { flag: "wx" },
    )
    save("request.json", { memo, copy, productPhoto: !!source, mode })
    try {
      if (mode === "vision") {
        const { reviewPair } = await import("./visualCritic.mjs")
        await reviewPair({
          config,
          dir: join(root, id),
          copy,
          source,
          usage,
          save,
        })
      } else {
        const poster = await campaign({
          recovered,
          config,
          memo,
          copy,
          photo: source,
          usage,
          save,
          baseline: mode === "baseline",
          stage: (s) => console.log(id, s),
        })
        fs.writeFileSync(join(dir, "poster.png"), poster)
      }
    } catch (e) {
      console.log(id, e.name, usage.failureStage)
    } finally {
      usage.elapsedMs = Date.now() - start
      save("usage.json", usage)
      console.log(
        id,
        usage.llmCalls,
        usage.imageCalls,
        usage.http,
        usage.falCostUSD,
      )
    }
  }),
)
