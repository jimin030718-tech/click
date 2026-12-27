import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { registerHooks } from "node:module"
import { randomUUID } from "node:crypto"
import { fileURLToPath } from "node:url"
import ts from "typescript"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { reviewPlan } from "./direction15Core.mjs"
import { HANGUL_RULE, liveCampaign } from "./liveCampaign.mjs"
import { textPrompt } from "./textEdit.mjs"
import { applyMoves, canEdit, removePart } from "./objectLock.ts"
import { duplicate, localChange, MAX_PARTS, reorder } from "./objectTools.ts"
import { fakeFal } from "./phase12Fixture.mjs"
import { scene, studio } from "./phase12EditFixture.mjs"

// 모두 가짜 fal 과 메모리 저장소로 확인한다. 외부 전송은 하지 않는다.

// ---- 1. 같은 문구로 다시 만들기 ----
const lastPrompt = (api) => api.fal.sent.findLast((item) => item.body?.prompt).body.prompt
async function setCopy(api, copy) {
  const [project] = [...api.storage.files.keys()].find((key) => key.endsWith("/project.json")).split("/")
  await api.storage.save(project, "project.json", JSON.stringify({ version: 1, copy, logo: false }), { replace: true })
}

test("같은 문구는 직접 고르지 않으면 지금처럼 거절한다", async () => {
  const api = await studio()
  const calls = api.fal.sent.length
  for (const [part, value, name] of [["title", "생딸기라떼", "상품명"], ["price", "6,500원", "가격"]])
    for (const redraw of [undefined, "", "no", true]) {
      const free = await api.inspect({ part, value, redraw })
      assert.match(free.message, new RegExp("지금 " + name + "과 같습니다"))
      assert.equal((await api.text({ part, value, redraw })).ok, false)
    }
  assert.deepEqual([api.fal.sent.length, api.rows.length], [calls, 2])
})

for (const [part, value] of [["title", "생딸기라떼"], ["price", "6,500원"]])
  test("잘못 그려졌다고 고르면 같은 문구로 한 번 다시 만든다 · " + part, async () => {
    const api = await studio()
    const { check } = await api.inspect({ part, value: "", redraw: "yes" })
    assert.deepEqual([check.value, check.previous, check.ratio, check.wide], [value, value, 1, null])
    assert.equal(api.fal.calls.submit, 2) // 무료 검사는 호출하지 않음

    const { job } = await api.text({ part, value: check.value, redraw: "yes" })
    assert.equal((await api.check(job.id)).job.status, "succeeded")
    assert.equal(api.fal.calls.submit, 3)
    const prompt = lastPrompt(api)
    assert.match(prompt, /may be misspelled or malformed\. Do not copy, trace or preserve the letter shapes/)
    assert.ok(prompt.includes("reads exactly " + JSON.stringify(value)))
    assert.doesNotMatch(prompt, /instead of|Match the original letterforms/)
    const { edits } = await api.project()
    assert.deepEqual([edits[0].part, edits[0].value], [part, value])
  })

test("다시 만들기도 동의, 하루 횟수, 중복 방지를 지킨다", async () => {
  const api = await studio()
  const redraw = { part: "title", value: "", redraw: "yes" }
  assert.equal((await api.text({ ...redraw, consent: "" })).code, "invalid")
  assert.equal(api.fal.calls.submit, 2)
  const key = randomUUID()
  const both = await Promise.all([api.text({ ...redraw, key }), api.text({ ...redraw, key })])
  assert.equal(new Set(both.map((item) => item.job.id)).size, 1)
  assert.equal(api.fal.calls.submit, 3)
  assert.equal((await api.text(redraw)).code, "busy")
  await api.check("3")
  for (const id of ["4", "5"]) {
    assert.equal((await api.text(redraw)).job.id, id)
    await api.check(id)
  }
  assert.equal((await api.text(redraw)).code, "limit")
  assert.equal(api.fal.calls.submit, 5)
})

test("다시 만들기에서는 문구를 바꾸거나 상품·장식을 고를 수 없다", async () => {
  const api = await studio()
  assert.match((await api.inspect({ part: "title", value: "차딸기라떼", redraw: "yes" })).message, /문구를 바꿀 수 없어요/)
  assert.match((await api.inspect({ part: "product", value: "스타일: 밝게", redraw: "yes" })).message, /가격과 상품명만/)
  assert.match((await api.inspect({ part: "title", value: "", redraw: "yes", scene: scene({ title: { locked: true } }) })).message, /잠금/)
})

test("글자를 바꾼 뒤에는 바꾼 문구를 다시 만든다", async () => {
  const api = await studio()
  const { job } = await api.text({ value: "8,500원" })
  await api.check(job.id)
  const applied = scene({ price: { edit: job.id } })
  assert.equal((await api.inspect({ value: "", redraw: "yes", scene: applied })).check.value, "8,500원")
})

test("행사 문구가 여러 줄이어도 상품명은 다시 만들고, 가격이 둘이면 추측하지 않는다", async () => {
  const api = await studio()
  await setCopy(api, "치즈돈까스\n정가 12,000원\n행사가 9,900원\n1월 5일부터 1월 11일까지\n배달 가능")
  assert.equal((await api.inspect({ part: "title", value: "", redraw: "yes" })).check.value, "치즈돈까스")
  assert.match((await api.inspect({ part: "price", value: "", redraw: "yes" })).message, /가격이 여러 개/)
  // 직접 고르지 않은 일반 수정은 지금과 같다.
  assert.match((await api.inspect({ part: "title", value: "돈까스" })).message, /다른 문구가 함께/)
  await setCopy(api, "치즈돈까스\n신메뉴")
  assert.equal((await api.inspect({ part: "title", value: "", redraw: "yes" })).check.value, "치즈돈까스")
  // 상품명 조각에 두 메뉴가 함께 있으면 하나만 다시 그리지 않는다.
  for (const copy of ["김밥\n떡볶이\n3,500원\n5,000원\n배달 가능", "김밥 3,500원\n떡볶이 5,000원\n배달 가능"]) {
    await setCopy(api, copy)
    assert.match((await api.inspect({ part: "title", value: "", redraw: "yes" })).message, /다른 문구가 함께/, copy)
  }
})

test("지시문은 음절을 자음과 모음으로 풀어 준다", () => {
  const prompt = textPrompt("title", "치즈돈까스", "치즈돈까스", false, true)
  assert.match(prompt, /치 = ㅊ \+ ㅣ; 즈 = ㅈ \+ ㅡ; 돈 = ㄷ \+ ㅗ \+ ㄴ; 까 = ㄲ \+ ㅏ; 스 = ㅅ \+ ㅡ/)
  assert.doesNotMatch(textPrompt("title", "BBQ", "BBQ", false, true), /each syllable/)
  assert.match(textPrompt("title", "딸기라떼", "생딸기라떼"), /Match the original letterforms/)
})

// ---- 2. 장식이 글자를 바꾸지 않게 하기 ----
const direction =
  "Develop a folded silhouette from the subject, using original Hangul lettering with crisp strokes. Keep the counters generous for legibility and let the graphic background follow the movement of each edge. Realistic photography should reveal the surface and interact with the shadows. Use contrast and rhythmic changes in scale to keep this campaign unmistakable even at a distance. Connect the price with the title."
const plan = {
  purpose: "promotion", idea: "folded silhouette", winner: 1, relationships: "echo", why: "distinctive", direction,
  candidates: ["fold", "reflection", "shadow"].map((transformation) => ({ observation: "form", transformation, risk: "contrast", repair: "light" })),
}
test("새 포스터 지시문에 한글 획 보호 지시가 들어가고 4096바이트를 넘지 않는다", async () => {
  let prompt
  await liveCampaign({
    config: { fal: "offline" }, memo: "치즈돈까스 9900원", copy: "치즈돈까스\n9,900원", usage: { llmCalls: 0 },
    send: fakeFal({ raw: plan }).send, onCopy: () => {}, deliver: (request) => { prompt = request.body.prompt },
  })
  assert.match(prompt, /Hangul consonant and vowel/)
  assert.match(prompt, /ornaments off the strokes/)
  assert.ok(prompt.endsWith("치즈돈까스\n9,900원"))
  assert.ok(Buffer.byteLength(prompt) <= 4096)
})
test("한도에 걸리면 획 보호 지시만 빼고, 그래도 넘으면 지금처럼 멈춘다", () => {
  const lock = (length) => ({ lines: ["치즈돈까스", "9,900원"], assets: "a".repeat(length), facts: "", request: "", lettering: HANGUL_RULE })
  const base = Buffer.byteLength(reviewPlan({ ...lock(0), lettering: undefined }, plan).prompt) + 1
  const room = 4096 - base
  const tight = reviewPlan(lock(room), plan).prompt
  assert.equal(Buffer.byteLength(tight), 4096)
  assert.doesNotMatch(tight, /ornaments off/)
  const fits = reviewPlan(lock(room - Buffer.byteLength(HANGUL_RULE) - 1), plan).prompt
  assert.equal(Buffer.byteLength(fits), 4096)
  assert.match(fits, /ornaments off/)
  assert.throws(() => reviewPlan(lock(room + 1), plan), /입력 예산 초과/)
})

// ---- 3. 편집 버튼 ----
const frame = { width: 1000, height: 1000 }
const part = (id, more = {}) => ({
  id, name: { title: "상품명", price: "가격", product: "상품" }[id] ?? id, src: id + ".png",
  x: 0.1, y: 0.1, w: 0.3, h: 0.2, dx: 0, dy: 0, size: 100, angle: 0, opacity: 1, visible: true, ...more,
})
const list = (more = {}) => ["background", "product", "title", "price"].map((id) => part(id, more[id]))

test("잠근 조각과 배경은 삭제, 이동, 크기 변경, 복제, 순서, 색 변경이 되지 않는다", () => {
  const parts = list({ title: { locked: true } })
  const [background, product, title] = parts
  assert.deepEqual([canEdit(background), canEdit(title), canEdit(product), canEdit(undefined)], [false, false, true, false])
  assert.equal(removePart(parts, title), parts)
  assert.equal(removePart(parts, background), parts)
  assert.deepEqual(removePart(parts, product).map((p) => p.id), ["background", "title", "price"])
  const moves = Object.fromEntries(parts.map((p) => [p.id, { x: 5, y: 6, size: 150 }]))
  const moved = applyMoves(parts, moves)
  assert.deepEqual(moved.map((p) => [p.dx, p.dy, p.size]), [[0, 0, 100], [5, 6, 150], [0, 0, 100], [5, 6, 150]])
  for (const fixed of [background, title]) {
    assert.equal(duplicate(parts, fixed), undefined)
    assert.equal(reorder(parts, fixed, 1), parts)
  }
  assert.deepEqual(localChange(product, "빨간색으로", frame), { tint: "#ff0000" })
  assert.deepEqual(localChange(product, "10% 크게", frame), { size: 110 })
})

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith("/EditorCanvas")) return { url: "stub:canvas", shortCircuit: true }
    if (specifier.startsWith("./") && context.parentURL?.endsWith(".tsx")) {
      const url = new URL(specifier, context.parentURL)
      if (existsSync(new URL(url.href + ".tsx"))) return { url: url.href + ".tsx", shortCircuit: true }
      if (specifier.endsWith(".css")) return { url: url.href, shortCircuit: true }
    }
    return next(specifier, context)
  },
  load(url, context, next) {
    const code = (source) => ({ format: "module", source, shortCircuit: true })
    if (url === "stub:canvas") return code("export const EditorCanvas = ({ flow }) => flow.preview")
    if (url.endsWith(".css")) {
      assert.ok(existsSync(new URL(url)), "스타일 파일이 저장소에 있어야 한다: " + url)
      return code("export default new Proxy({}, { get: (_, name) => String(name) })")
    }
    if (!url.endsWith(".tsx")) return next(url, context)
    return code(ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
      compilerOptions: { module: "ESNext", target: "ES2022", jsx: "react-jsx" },
    }).outputText)
  },
})
const { default: ObjectCanvas } = await import("./ObjectCanvas.tsx")
function screen(parts) {
  const service = {
    originals: list(), parts, reveal: {}, edits: [], stage: "", left: 3, blocked: "",
    check: async () => ({}), change: async () => ({}), save: async () => null,
  }
  const html = renderToStaticMarkup(createElement(ObjectCanvas, {
    frame: { id: "1", ...frame, url: "poster.webp" }, close() {}, replay: false, service,
  }))
  return {
    html,
    // null: 버튼 없음, true: 누를 수 있음. 잠금은 안쪽 fieldset 전체를 끄기도 한다.
    can(label) {
      const tag = html.match(new RegExp("<button([^>]*)>" + label + "</button>"))
      return tag && !/\sdisabled=""/.test(tag[1])
    },
  }
}
test("편집 화면에 모든 버튼이 있고, 할 일이 없는 버튼은 꺼져 있다", () => {
  const { can, html } = screen(list())
  for (const label of ["잠그기", "숨김", "복제", "삭제", "앞으로", "맨 앞으로", "15° 회전"]) assert.equal(can(label), true, label)
  for (const label of ["되돌리기", "다시 실행", "뒤로", "원래 색", "바꾸기", "PNG 저장"]) assert.equal(can(label), false, label)
  for (const label of ["작게 보기", "크게 보기", "말로 바꾸기", "다른 색 고르기"]) assert.ok(html.includes(`aria-label="${label}"`), label)
  assert.doesNotMatch(html, /스타일:/)
})
test("잠근 조각에서는 잠금 풀기만 누를 수 있다", () => {
  const { can, html } = screen(list({ product: { locked: true } }))
  assert.equal(can("잠금 풀기"), true)
  for (const label of ["숨김", "복제", "삭제", "앞으로", "맨 앞으로", "15° 회전"]) assert.equal(can(label), false, label)
  assert.match(html, /<fieldset disabled="" class="adjust">/)
})
test("조각이 가득 차면 복제할 수 없고, 색을 바꾼 조각은 화면에도 그 색으로 보인다", () => {
  const copies = Array.from({ length: MAX_PARTS - 4 }, (_, i) => part("title_copy_" + (i + 1), { name: "상품명" }))
  assert.equal(screen([...list(), ...copies]).can("복제"), false)
  assert.match(screen(list({ title: { tint: "#d3222a" } })).html, /background-color:#d3222a[^"]*mask-image:url/)
})
