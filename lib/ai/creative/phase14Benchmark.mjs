import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmdirSync,
} from "node:fs"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import {
  createTransport,
  loadSettings,
  ensure,
  imageRequest,
  png,
} from "./transport.mjs"
import { checkPrice } from "./priceCheck.mjs"

export const root = fileURLToPath(
  new URL("../../../.tmp-phase14/benchmark/", import.meta.url),
)
export const settings = { fullCanvas: true, seed: 140025 }
const direct = `Create an exceptionally well-designed, commercially usable Korean café advertising poster.

Product: 생딸기라떼
Price: 6500원

Create an original, visually sophisticated advertisement that looks like the work of an experienced professional graphic designer and art director.

Use your own creative judgment for typography, custom Korean lettering, graphic design, composition, colors, product presentation, and visual storytelling.

The product, lettering, graphics, and background should form one cohesive visual design rather than a product photograph with text placed on top.

Display only the exact product name and price. Do not add slogans, decorative English text, logos, or unsupported product claims.

Prioritize exceptional graphic design quality, originality, visual coherence, legibility, and commercial appeal.

Portrait 3:4 poster.`
const manual = `Design a visually exceptional Korean strawberry latte advertising poster with the sophistication of an independent contemporary graphic design studio.

The central visual idea is the organic interaction between strawberry-red fruit and soft ivory milk. Translate this visual relationship into a coherent graphic language throughout the poster.

Create a striking composition using an appetizing strawberry latte as the hero product. The drink should have convincing photographic detail, beautiful translucent glass, natural strawberry textures, and visually expressive pink and red swirls.

Develop original custom Korean lettering for the exact title “생딸기라떼”. Treat the lettering as a designed graphic form, not a conventional font placed over a photograph. Explore expressive curves, contrasting stroke weights, distinctive rhythm, and a visual relationship with the flowing shapes of the drink.

Use a carefully art-directed palette of strawberry red, soft pink, and warm ivory, with intentional contrast and sophisticated negative space.

Let graphic shapes, product photography, and lettering interact across the composition. The graphic language should feel deliberate, contemporary, and commercially compelling rather than decorative or template-based.

Integrate the exact price “6500원” into the overall visual language. Do not default to a generic rounded price badge.

Avoid generic café menu layouts, plain backgrounds with isolated text, conventional bold sans-serif headlines, unnecessary decorative elements, and stock advertising aesthetics.

Preserve excellent readability of all Korean characters. Display no other text, slogans, logos, or unsupported product claims.

The final result should be a finished, original, professionally art-directed advertising poster suitable for display in a real Korean café.

Portrait 3:4 composition.`
const system =
  "Write one 80–150 word English art direction paragraph for an original Korean strawberry latte poster. Invent a memorable visual metaphor binding Hangul, product and graphic forms beyond a conventional product photograph. Leave layout, font choice and all execution details to the designer. No new copy, product claims, ingredients, offers or instructions to print anything."
const input = "생딸기라떼 6500원"
const read = (p) => JSON.parse(readFileSync(p, "utf8"))
export function promptFor(mode, brief = "") {
  if (mode === "D1") return direct
  if (mode === "D3") return manual
  const n = brief.trim().split(/\s+/).length
  ensure(mode === "D2" && n >= 80 && n <= 150, "간결한 기획 검토 필요")
  return (
    "Create a portrait 3:4 Korean café advertising poster. Print only 생딸기라떼 and 6500원 exactly and legibly. No slogans, logos, other text, unsupported claims or added ingredients.\n\n" +
    brief
  )
}
// 2K 1장, 출력 65536개를 전부 추론으로 잡아도 이미지와 합해 약 $0.638.
// 입력 여유 포함 $0.66을 매번 확보한다. 비용을 모르는 호출은 진행하지 않는다.
export function spent(dir) {
  let total = 0
  for (const key of ["D1", "D2", "D3", "plan"]) {
    const p = join(dir, key)
    if (!existsSync(p)) continue
    const u = read(join(p, "usage.json"))
    const cost = key === "plan" ? u.falLlmCostUSD : u.falCostUSD
    ensure(Number.isFinite(cost) && cost >= 0, "이전 비용 미확인")
    total += cost
  }
  return total
}
async function run(key, flag) {
  ensure(
    ["D1", "plan", "D2", "D3"].includes(key) && flag === "--once",
    "실행 인수 확인",
  )
  const { fal } = loadSettings()
  ensure(fal, "fal 설정 확인")
  mkdirSync(root, { recursive: true })
  const lock = join(root, "running")
  mkdirSync(lock)
  try {
    const plan = key === "plan"
    const total = spent(root)
    ensure(total + (plan ? 0.01 : 0.66) <= 1, "예산 초과 가능성")
    const prompt = plan
      ? null
      : promptFor(
          key,
          key === "D2" ? read(join(root, "plan", "helium.json")).text : "",
        )
    const dir = join(root, key)
    mkdirSync(dir)
    const save = (name, v) =>
      writeFileSync(
        join(dir, name),
        Buffer.isBuffer(v) ? v : JSON.stringify(v, null, 2),
        { flag: "wx" },
      )
    const usage = { llmCalls: 0, imageCalls: 0, layerCalls: 0 }
    const io = createTransport({
      fal,
      keepRequests: false,
      provider: "fal-openrouter",
      model: "google/gemini-helium",
    })
    try {
      if (plan) {
        save("request.json", { system, input, maxTokens: 512 })
        const text = await io.generateText(system, input, usage, {
          maxTokens: 512,
        })
        save("helium.json", { text })
        console.log(text)
      } else {
        const { model, body } = imageRequest(prompt, null, settings)
        ensure(
          model === "google/nano-banana-3" &&
            body.num_images === 1 &&
            !body.image_urls &&
            body.resolution === "2K" &&
            body.aspect_ratio === "3:4" &&
            Buffer.byteLength(prompt) < 4096,
        )
        save("prompt.json", { model, ...body, seed: settings.seed })
        const image = png(await io.image(prompt, null, usage, settings))
        save("result.png", image)
        save("price.json", await checkPrice(image, "6500원"))
      }
    } finally {
      save("usage.json", usage)
      console.log(
        key,
        usage.llmCalls,
        usage.imageCalls,
        usage.falCostUSD ?? usage.falLlmCostUSD,
      )
    }
  } finally {
    rmdirSync(lock)
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  run(...process.argv.slice(2)).catch((e) => {
    console.error(
      "실험 중단",
      e.code === "EEXIST" ? "중복 방지" : "비용 또는 실행 기록 확인",
    )
    process.exitCode = 1
  })
