// 말로 고치기: 접수 → 자리 정하기 → 그리기 → 바뀐 부분만 합치기. 전부 가짜 fal 이고 외부 전송은 없습니다.
import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import test from "node:test"
import sharp from "sharp"
import { poster } from "./phase10Fixture.mjs"
import { jsonRequest, orderRequest, ORIGIN, picture } from "./phase12Fixture.mjs"
import { names, quiet, scene, studio } from "./phase12EditFixture.mjs"
import { checkPlan, isTextRequest, TEXT_ONLY } from "./service/change.ts"
import { mergeChange } from "./service/mergeChange.ts"

const W = 1200
const H = 1600
const WISH = "빨간 상품 오른쪽 아래에 딸기를 놓아 줘"
// 바탕: 상품 (350,600) 500x500, 제목 (300,150) 600x120, 가격 (350,1250) 500x200
const TEXTS = [[90, 240, 175, 760], [775, 285, 910, 715]]
const BOX = [440, 740, 620, 920] // 포스터의 오른쪽 가운데 빈 자리: x 888~1104, y 704~992
const LOCAL = { kind: "local", boxes: [BOX], texts: TEXTS, instruction: "Add one strawberry to the right of the red product." }

const svg = (body) => ({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${body}</svg>`) })
const berry = (cx = 990, cy = 840, r = 60) =>
  `<defs><radialGradient id="g"><stop offset=".5" stop-color="#40301c" stop-opacity=".5"/><stop offset="1" stop-color="#40301c" stop-opacity="0"/></radialGradient></defs>
   <ellipse cx="${cx}" cy="${cy + r}" rx="${r * 1.3}" ry="${r * 0.5}" fill="url(#g)"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="#d8203a"/>`
const draw = (body, base = poster) => sharp(base).composite([svg(body)]).removeAlpha().png().toBuffer()
const pixels = async (image) => (await sharp(image).removeAlpha().raw().toBuffer())
const at = (data, x, y, w = W) => [...data.subarray((y * w + x) * 3, (y * w + x) * 3 + 3)]
const near = (a, b, gap = 12) => a.every((v, i) => Math.abs(v - b[i]) <= gap)

/** 두 그림이 다른 픽셀의 범위와 글자 자리에서 다른 픽셀 수 */
function differences(a, b, texts = TEXTS, w = W, h = H) {
  let count = 0, letters = 0, box = [Infinity, Infinity, -1, -1]
  for (let i = 0; i < w * h; i++) {
    if (a[i * 3] === b[i * 3] && a[i * 3 + 1] === b[i * 3 + 1] && a[i * 3 + 2] === b[i * 3 + 2]) continue
    const x = i % w, y = (i - x) / w
    count++
    box = [Math.min(box[0], y), Math.min(box[1], x), Math.max(box[2], y), Math.max(box[3], x)]
    if (texts.some((t) => y >= t[0] / 1000 * h && y < t[2] / 1000 * h && x >= t[1] / 1000 * w && x < t[3] / 1000 * w)) letters++
  }
  return { count, letters, box }
}
async function merged(after, boxes = [BOX], texts = TEXTS, before = poster) {
  const result = await mergeChange(before, after, boxes, texts)
  assert.ok(result.image, JSON.stringify(result))
  const [old, now] = [await pixels(before), await pixels(result.image)]
  for (let i = 0; i < result.mask.length; i++)
    if (!result.mask[i] && (old[i * 3] !== now[i * 3] || old[i * 3 + 1] !== now[i * 3 + 1] || old[i * 3 + 2] !== now[i * 3 + 2]))
      assert.fail("가림판 밖이 바뀜 " + i)
  const change = differences(old, now, texts)
  assert.equal(change.letters, 0)
  return { ...result, old, now, change }
}

const URL_AFTER = "after"
/** 원본 포스터 1번이 있는 화면 */
async function open(after, { raw = LOCAL, split = false, env, files, ...rest } = {}) {
  const api = await studio({
    split, files: { [URL_AFTER]: after ?? (await draw(berry())), ...files },
    env: { CLICK_CREATIVE_DAILY_GENERATE: "9", ...env }, ...rest,
  })
  api.fal.script.raw = raw
  api.fal.script.files = [URL_AFTER]
  api.fal.script.cost = 0.12
  api.before = { ...api.fal.calls }
  api.paid = () => [api.fal.calls.plan - api.before.plan, api.fal.calls.submit - api.before.submit]
  api.say = (body = {}, origin = ORIGIN) =>
    api.service.edit(jsonRequest("jobs", {
      kind: "change", key: randomUUID(), parentId: "1", edited: null, request: WISH, consent: "yes", ...body,
    }, { origin }))
  api.saved = (id, name) => api.storage.files.get(`${api.rows.find((row) => row.id === id).project}/${name}`)
  api.posters = async () => (await api.service.status(api.get)).posters
  return api
}
async function capture(run) {
  const logs = []
  const real = {}
  for (const level of ["log", "info", "warn", "error"]) {
    real[level] = console[level]
    console[level] = (...args) => logs.push(args)
  }
  try {
    return { result: await run(), logs: JSON.stringify(logs) }
  } finally {
    Object.assign(console, real)
  }
}

// ---- 합치기 ----
test("합치기: 새 물체와 그림자만 들어가고 나머지는 원본 픽셀 그대로예요", async () => {
  const { now, change, mask } = await merged(await draw(berry()))
  assert.ok(near(at(now, 990, 840), [216, 32, 58]))
  assert.ok(!near(at(now, 990, 915), [244, 233, 216], 20), "그림자가 이어져야 함")
  assert.ok(change.box[1] > 860 && change.box[0] > 740 && change.box[2] < 1000, change.box.join())
  assert.equal(mask[840 * W + 990], 255)
})

test("합치기: 3px 밀리고 밝기가 달라도 엉뚱한 곳은 그대로예요", async () => {
  const moved = await sharp(await draw(berry()))
    .extend({ left: 3, top: 2, background: "#f4e9d8" }).extract({ left: 0, top: 0, width: W, height: H }).png().toBuffer()
  const after = await sharp(moved).removeAlpha().linear([1, 1, 1], [-6, -4, -7]).png().toBuffer()
  const { now, change } = await merged(after)
  assert.ok(near(at(now, 990, 840), [216, 32, 58]), at(now, 990, 840).join())
  assert.ok(change.box[1] > 860 && change.box[3] < 1110, change.box.join())
  assert.ok(near(at(now, 990, 770), [244, 233, 216], 3))
})

test("합치기: 다른 크기로 받아 줄이고 잡음이 섞여도 물체만 바뀌어요", async () => {
  const noise = Buffer.alloc(1536 * 2048 * 3)
  let seed = 7
  const big = await sharp(await draw(berry())).resize(1536, 2048).removeAlpha().raw().toBuffer()
  for (let i = 0; i < noise.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    noise[i] = Math.min(255, Math.max(0, big[i] + ((seed >> 16) % 9) - 4))
  }
  const { change } = await merged(await sharp(noise, { raw: { width: 1536, height: 2048, channels: 3 } }).png().toBuffer())
  assert.ok(change.box[1] > 850 && change.box[0] > 730 && change.box[2] < 1010, change.box.join())
})

test("합치기: AI가 글자까지 바꿔 그려도 글자 자리는 원본이에요. 상자가 글자와 겹쳐도 같아요", async () => {
  const after = await draw(berry() + `<rect x="350" y="1250" width="500" height="200" fill="#0044cc"/><rect x="300" y="150" width="600" height="120" fill="#fff"/>`)
  await merged(after)
  const { change } = await merged(after, [BOX, [740, 250, 960, 780]])
  assert.equal(change.letters, 0)
})

test("합치기: 상자 밖으로 나간 물체는 잘리지 않게 넓히고, 글자 쪽으로는 넓히지 않아요", async () => {
  // 상자(x 888~1104)의 5%보다 왼쪽 위로 더 나감
  const { now } = await merged(await draw(berry(960, 660, 70)), [[440, 780, 560, 900]])
  assert.ok(near(at(now, 960, 596), [216, 32, 58], 25), at(now, 960, 596).join())
  const { change } = await merged(await draw(berry(900, 1180, 110)), [[660, 720, 760, 830]])
  assert.equal(change.letters, 0)
})

test("합치기: 물건을 빼면 그 자리만 배경이 돼요", async () => {
  const before = await draw(berry())
  const { now, change } = await merged(await sharp(poster).removeAlpha().png().toBuffer(), [BOX], TEXTS, before)
  assert.ok(near(at(now, 990, 840), [244, 233, 216], 3))
  assert.ok(change.count > 10_000)
})

test("합치기: 바뀐 곳이 없거나 너무 작거나 상자 밖만 바뀌면 저장하지 않아요", async () => {
  for (const body of ["", berry(990, 840, 9), `<circle cx="150" cy="1000" r="60" fill="#d8203a"/>`])
    assert.deepEqual(await mergeChange(poster, await draw(body), [BOX], TEXTS), { problem: "change-none" })
})

test("합치기: 그림 전체를 새로 그렸으면 쓰지 않아요", async () => {
  const other = await sharp({ create: { width: W, height: H, channels: 3, background: "#224466" } }).png().toBuffer()
  assert.deepEqual(await mergeChange(poster, other, [BOX], TEXTS), { problem: "image" })
})

test("합치기: 2K 그림도 10초 안에 끝나고 다시 해도 같은 결과예요", async () => {
  const size = [1792, 2400]
  const before = await sharp(poster).resize(...size).removeAlpha().png().toBuffer()
  const after = await sharp(await draw(berry())).resize(...size).png().toBuffer()
  const start = performance.now()
  const first = await mergeChange(before, after, [BOX, [440, 40, 640, 240], [640, 740, 740, 940]], TEXTS)
  const spent = performance.now() - start
  assert.ok(spent < 10_000, spent + "ms")
  const again = await mergeChange(before, after, [BOX, [440, 40, 640, 240], [640, 740, 740, 940]], TEXTS)
  assert.ok(first.image.equals(again.image))
})

// ---- 요청 읽기 ----
test("글자를 바꾸는 요청만 막고, 글자를 위치로 말한 요청은 막지 않아요", () => {
  for (const text of ["가격을 5000원으로 바꿔줘", "가격 바꿔줘", "글자를 더 크게 해줘", "전화번호 010-1234-5678 넣어줘", "날짜를 1월 5일로 고쳐 줘",
    "문구 빼줘", "제목을 딸기라떼로 바꿔줘", "6500원을 7000원으로 바꿔줘", "딸기 넣고 가격은 지워줘", "'신메뉴'라고 써줘", "글자 색을 빨갛게 바꿔줘"])
    assert.equal(isTextRequest(text), true, text)
  for (const text of ["가격 옆에 딸기 넣어줘", "가격 위에 있는 컵 빼줘", "제목 아래에 딸기를 추가해 줘", "글자는 그대로 두고 딸기를 넣어줘", "글자 안 가리게 딸기 넣어줘",
    "생딸기라떼 옆에 딸기가 있으면 좋겠어", "6500원 옆에 딸기 넣어줘", "라떼를 가격 오른쪽으로 옮겨줘", "가격표 같은 장식 빼줘", "컵을 더 크게 해줘", "글자 뒤 얼룩 지워줘"])
    assert.equal(isTextRequest(text), false, text)
})

test("좌표를 다시 검사해요", () => {
  assert.equal(typeof checkPlan(LOCAL), "object")
  for (const change of [
    { boxes: [] }, { boxes: [BOX, BOX, BOX, BOX] }, { boxes: [[620, 740, 440, 920]] }, { boxes: [[0, 0, 1001, 100]] }, { boxes: [[1.5, 0, 100, 100]] },
    { boxes: [[440, 740, 445, 920]] }, { boxes: [["1", 0, 100, 100]] }, { boxes: "x" }, { texts: [] }, { texts: [[5, 5, 5, 9]] }, { instruction: " " },
    { boxes: [TEXTS[0]] }, { kind: "other" },
  ]) assert.equal(checkPlan({ ...LOCAL, ...change }), "change-spot", JSON.stringify(change))
  assert.equal(checkPlan({ ...LOCAL, boxes: [[0, 0, 800, 800]] }), "change-wide")
  assert.equal(checkPlan(null), "change-spot")
})

// ---- 접수부터 완성까지 ----
test("고친 그림은 새 포스터가 되고 원본은 그대로예요", async () => {
  const api = await open()
  const originals = new Map(api.storage.files)
  const { result: answer, logs } = await capture(async () => {
    const answer = await api.say()
    assert.equal(answer.created, true, JSON.stringify(answer))
    assert.equal((await api.check(answer.job.id)).job.status, "succeeded")
    return answer
  })
  const { id } = answer.job
  const row = api.rows.find((item) => item.id === id)
  assert.deepEqual(api.paid(), [1, 1])
  assert.equal(row.kind, "generate")
  assert.equal(row.parent, null)
  assert.notEqual(row.project, api.rows[0].project)
  assert.ok(Math.abs(row.costUsd - 0.13) < 1e-9)
  for (const [name, body] of originals) assert.ok(api.storage.files.get(name).equals(body), name)
  const change = differences(await pixels(poster), await pixels(api.saved(id, "poster.png")))
  assert.ok(change.count > 5000 && change.letters === 0)
  assert.ok(api.saved(id, "preview.webp"))
  assert.deepEqual(JSON.parse(api.saved(id, "project.json")), JSON.parse(api.saved("1", "project.json")))
  assert.deepEqual(JSON.parse(api.saved(id, "change.json")), { version: 1, boxes: [BOX], texts: TEXTS })
  assert.deepEqual((await api.posters()).map((item) => item.id), [id, "1"])

  // 보낸 내용: 요청은 자리 정하기에만, JSON 으로 구분해서 갑니다.
  const plan = api.fal.sent.findLast((item) => item.path.includes("openrouter"))
  assert.equal(plan.headers["X-Fal-Store-IO"], "0")
  assert.ok(plan.body.messages[1].content.includes(JSON.stringify({ request: WISH })))
  const small = await sharp(Buffer.from(plan.body.image_urls[0].split(",")[1], "base64")).metadata()
  assert.deepEqual([small.format, small.height], ["webp", 1280])
  const image = api.fal.sent.findLast((item) => item.body?.image_urls && item.path.includes("nano-banana"))
  assert.ok(image.path.endsWith("google/nano-banana-3/edit"))
  assert.equal(image.body.resolution, "2K")
  assert.equal(image.body.sync_mode, false)
  assert.equal(image.headers["X-Fal-No-Retry"], "1")
  assert.ok(Buffer.from(image.body.image_urls[0].split(",")[1], "base64").equals(api.saved(id, "before.png")))

  // 요청 원문은 장부, 저장 파일, 로그 어디에도 없습니다.
  const kept = JSON.stringify(api.rows) + logs + [...api.storage.files].map(([name, body]) => name + (name.endsWith("json") ? body : "")).join()
  for (const word of [WISH, "딸기를", LOCAL.instruction]) assert.ok(!kept.includes(word), word)
})

test("마무리가 도중에 멈춰도 이어받으면 같은 결과이고 비용은 한 번이에요", async () => {
  const api = await open()
  const { job } = await api.say()
  const { save } = api.storage
  api.storage.save = async (project, name, ...rest) => {
    if (name === "preview.webp") throw new Error("offline")
    return save(project, name, ...rest)
  }
  await quiet(() => api.check(job.id))
  const first = api.saved(job.id, "poster.png")
  api.storage.save = save
  api.clock.now += 4 * 60 * 1000
  assert.equal((await api.check(job.id)).job.status, "succeeded")
  assert.ok(first.equals(api.saved(job.id, "poster.png")))
  assert.deepEqual(api.paid(), [1, 1])
})

test("일부분이 아니거나 글자이거나 알 수 없으면 이미지 호출 없이 실비만 정산해요", async () => {
  for (const [raw, message] of [
    [{ ...LOCAL, kind: "wide", boxes: [] }, /일부분만 고칠 수 있어요/],
    [{ ...LOCAL, boxes: [[0, 0, 900, 900]] }, /일부분만 고칠 수 있어요/],
    [{ ...LOCAL, kind: "text", boxes: [] }, new RegExp(TEXT_ONLY.slice(0, 20))],
    [{ ...LOCAL, kind: "unclear", boxes: [] }, /무엇을 어디에 바꿀지/],
    [{ ...LOCAL, boxes: [[600, 740, 440, 920]] }, /바꿀 자리를 정하지 못했어요/],
    [[], /바꿀 자리를 정하지 못했어요/],
  ]) {
    const api = await open(null, { raw })
    const { result: answer } = await capture(() => api.say())
    assert.equal(answer.ok, false)
    assert.match(answer.message, message)
    assert.deepEqual(api.paid(), [1, 0])
    assert.equal(api.rows[1].status, "failed")
    assert.equal(api.rows[1].costUsd, 0.01)
    assert.ok(![...api.storage.files.keys()].some((name) => name.startsWith(api.rows[1].project)))
    assert.equal((await api.posters()).length, 1)
  }
})

test("바뀐 곳이 없거나 크기가 틀린 그림이면 실패로 끝나고 원본은 그대로예요", async () => {
  for (const [after, message] of [
    [await draw(""), /바뀐 곳을 찾지 못했어요/],
    [await picture(2000, 2000), /완성된 그림에 문제가 있어/],
    [await picture(900, 1200), /완성된 그림에 문제가 있어/],
  ]) {
    const api = await open(after)
    const { job } = await api.say()
    const done = (await api.check(job.id)).job
    assert.equal(done.status, "failed")
    assert.match(done.message, message)
    assert.equal(api.saved(job.id, "poster.png"), undefined)
    assert.deepEqual((await api.posters()).map((item) => item.id), ["1"])
  }
})

test("저장소가 고장 나면 이미지 호출 없이 멈춰요. AI가 거절하면 횟수를 돌려줘요", async () => {
  const api = await open()
  const { save } = api.storage
  api.storage.save = async () => { throw new Error("offline") }
  const { result: answer } = await capture(() => api.say())
  assert.match(answer.message, /보관할 곳에 문제/)
  assert.deepEqual(api.paid(), [1, 0])
  api.storage.save = save
  api.fal.script.plan = new Response("{}", { status: 429 })
  await capture(() => api.say())
  assert.equal(api.rows.at(-1).status, "cancelled")
  assert.deepEqual(api.paid(), [2, 0])
})

test("자격이 없거나 요청이 잘못되면 예약도 호출도 하지 않아요", async () => {
  const api = await open()
  const refuse = async (body, code, message, origin) => {
    const answer = await api.say(body, origin)
    assert.equal(answer.code, code, JSON.stringify([body, answer]))
    if (message) assert.match(answer.message, message)
  }
  await refuse({}, "origin", null, "https://evil.example")
  await refuse({ consent: "" }, "invalid", /동의/)
  await refuse({ request: " 딸 " }, "invalid", /2~200자/)
  await refuse({ request: "딸".repeat(201) }, "invalid", /2~200자/)
  await refuse({ request: undefined }, "invalid")
  await refuse({ request: "가격을 5000원으로 바꿔줘" }, "invalid", new RegExp(TEXT_ONLY.slice(0, 20)))
  await refuse({ edited: undefined }, "invalid")
  await refuse({ edited: "0123456789abcdef" }, "changed")
  await refuse({ key: "x" }, "invalid")
  await refuse({ parentId: "99" }, "not-found")
  api.state.user = "102"
  await refuse({}, "not-found")
  api.state.user = "103"
  await refuse({}, "not-allowed")
  api.state.user = null
  await refuse({}, "login")
  assert.equal(api.rows.length, 1)
  assert.deepEqual(api.paid(), [0, 0])
})

test("스위치로 이 기능만 끌 수 있고 화면에도 알려 줘요", async () => {
  const on = await open()
  assert.equal((await on.service.status(on.get)).change, true)
  const off = await open(null, { env: { CLICK_CREATIVE_CHANGE: "off" } })
  assert.equal((await off.service.status(off.get)).change, false)
  assert.equal((await off.say()).code, "off")
  assert.deepEqual(off.paid(), [0, 0])
  assert.equal((await off.split()).created, true)
})

test("같은 번호로 다시 보내면 기존 작업을 돌려줘요", async () => {
  const api = await open()
  const key = randomUUID()
  const [a, b] = await Promise.all([api.say({ key }), api.say({ key })])
  const c = await api.say({ key, request: "다른 말로 바꿔 보낸 요청" })
  assert.equal(new Set([a, b, c].map((answer) => answer.job.id)).size, 1)
  assert.equal([a, b, c].filter((answer) => answer.created).length, 1)
  assert.deepEqual(api.paid(), [1, 1])
})

test("횟수와 예산은 새 포스터와 똑같이 셉니다", async () => {
  const limited = await open(null, { env: { CLICK_CREATIVE_DAILY_GENERATE: "1" } })
  assert.equal((await limited.say()).code, "limit")
  const poor = await open(null, { env: { CLICK_CREATIVE_DAILY_USD: "0.3" } })
  assert.equal((await poor.say()).code, "budget")
  assert.deepEqual([...limited.paid(), ...poor.paid()], [0, 0, 0, 0])
})

test("편집본을 보고 있으면 편집본을 바탕으로 고쳐요. 그 사이 바뀌었으면 멈춰요", async () => {
  const api = await open(null, { split: true })
  await api.save(scene({ product: { visible: false } }))
  const key = (await api.poster()).edited
  assert.ok(key)
  const shown = await sharp(await new Response((await api.edited("png", key)).file.stream).arrayBuffer()).removeAlpha().png().toBuffer()
  api.files[URL_AFTER] = await draw(berry(), shown)
  const { job } = await api.say({ edited: key })
  assert.equal((await api.check(job.id)).job.status, "succeeded")
  const { width, height } = await sharp(api.saved(job.id, "before.png")).metadata()
  assert.deepEqual([width, height], [W, H])
  const now = await pixels(api.saved(job.id, "poster.png"))
  assert.ok(near(at(now, 600, 850), [244, 233, 216], 3), "편집본에서 숨긴 상품이 다시 나타나면 안 됨")
  assert.ok(near(at(now, 990, 840), [216, 32, 58]))

  await api.save(scene({ product: { visible: false, dx: 0 }, title: { visible: false } }))
  const count = api.rows.length
  assert.equal((await api.say({ edited: key })).code, "changed")
  assert.equal(api.rows.length, count)
})

test("고친 포스터를 다시 고치고, 나누고, 원본을 지운 뒤에도 열 수 있어요", async () => {
  const api = await open()
  const first = (await api.say()).job.id
  await api.check(first)
  const once = api.saved(first, "poster.png")
  api.files[URL_AFTER] = await draw(berry(170, 840), once)
  api.fal.script.raw = { ...LOCAL, boxes: [[440, 60, 620, 230]] }
  const second = (await api.say({ parentId: first })).job.id
  assert.equal((await api.check(second)).job.status, "succeeded")
  const now = await pixels(api.saved(second, "poster.png"))
  assert.ok(near(at(now, 990, 840), [216, 32, 58]) && near(at(now, 170, 840), [216, 32, 58]))

  assert.equal((await api.service.remove(jsonRequest("projects/1", {}, { method: "DELETE" }), "1")).deleted, true)
  const file = await api.service.file(new Request(`${ORIGIN}/api/creative/files/${first}/poster.png`), first, "poster.png")
  assert.ok(Buffer.from(await new Response(file.file.stream).arrayBuffer()).equals(once))

  const { layers } = await import("./phase10Fixture.mjs")
  api.files.product = await draw2(layers.product, berry())
  api.fal.script.files = names
  const split = await api.split({ parentId: first })
  assert.equal(split.created, true)
  assert.equal((await api.check(split.job.id)).job.status, "succeeded")
  assert.ok((await api.service.project(api.get, first)).layers)
})
const draw2 = (base, body) => sharp(base).composite([svg(body)]).png().toBuffer()

test("바탕 그림과 표식 파일은 주소로 받을 수 없어요", async () => {
  const api = await open()
  const { job } = await api.say()
  await api.check(job.id)
  for (const name of ["before.png", "change.json", "project.json"])
    assert.equal((await api.service.file(api.get, job.id, name)).code, "not-found")
})

test("보통 포스터 생성 요청의 본문은 이전과 같아요", async () => {
  const api = await open(null, { raw: undefined })
  delete api.fal.script.raw
  const start = api.fal.sent.length
  await api.service.create(await orderRequest())
  const bodies = api.fal.sent.slice(start).map(({ path, body }) => [path, body])
  assert.equal(createHash("sha256").update(JSON.stringify(bodies)).digest("hex"), "b7efb6881d9577344af2acdb97c70a10557965d2397a7413c642d4d8b07d297e")
})
