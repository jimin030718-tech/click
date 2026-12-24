import test from "node:test"
import sharp from "sharp"
import assert from "node:assert/strict"
import { campaign, fields } from "./campaign.mjs"
import { cards } from "./phase14Cards.mjs"
import { menus, budget } from "./phase14Run.mjs"
import { selectReferencePrinciples } from "./referenceKnowledge.mjs"
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
test("확인한 카드만 사용하고 메뉴별로 원리를 달리한다", () => {
  assert.equal(new Set(cards.map((c) => c.id)).size, 30)
  const picks = Object.values(menus).map((memo) =>
    selectReferencePrinciples({ memo }, 3, cards),
  )
  assert.ok(picks.every((p) => p.length === 3))
  assert.equal(new Set(picks.map((p) => p[0].id)).size, 4)
})
const plan = {
  concepts: ["arc", "tower", "spiral"].map((idea, i) => ({
    idea,
    spatialMove: ["diagonal", "vertical", "central"][i],
    medium: ["print", "collage", "ink"][i],
    weakness: "density",
    scores: Object.fromEntries(
      [
        "originality",
        "productFit",
        "purpose",
        "craft",
        "lettering",
        "storeUse",
      ].map((k) => [k, 8]),
    ),
  })),
  design: Object.fromEntries(
    fields.map((f) => [f, "Deep red graphic curves."]),
  ),
  winner: 2,
  why: "Best rhythm",
  moodLine: "고운빛",
  copyCheck: "emotion-only",
  appeal: { texture: "Fine ridges." },
}
test("fal 모의 실행에서 기획과 이미지 각 1회, 첨부와 레이어 요청 없음", async () => {
  const calls = [],
    saved = {}
  const usage = { llmCalls: 0, imageCalls: 0, layerCalls: 0 }
  const png = await sharp({
    create: { width: 300, height: 400, channels: 3, background: "red" },
  })
    .png()
    .toBuffer()
  await campaign({
    experiment14: "C",
    config: { fal: "mock" },
    usage,
    memo: menus.latte,
    copy: "생딸기라떼\n6500원",
    stage: () => {},
    save: (k, v) => (saved[k] = v),
    beforeImage14: () => assert.equal(usage.falLlmCostUSD, 0.01),
    send: async (url, options) => {
      calls.push(url)
      const body = JSON.parse(options.body)
      assert.equal(body.image_urls, undefined)
      if (calls.length === 1) {
        assert.equal(body.model, "google/gemini-helium")
        return Response.json({
          usage: { cost: 0.01 },
          choices: [{ message: { content: JSON.stringify(plan) } }],
        })
      }
      assert.equal(body.prompt, saved["prompt.json"].prompt)
      assert.equal(body.resolution, "2K")
      return Response.json({
        images: [{ url: "data:image/png;base64," + png.toString("base64") }],
      })
    },
  })
  assert.deepEqual(calls, [
    "https://fal.run/openrouter/router/openai/v1/chat/completions",
    "https://fal.run/google/nano-banana-3",
  ])
  assert.equal(usage.layerCalls, 0)
})
async function render(mode, raw = plan) {
  const log = {}
  const request = await campaign({
    config: { fal: "mock" },
    memo: menus.latte,
    copy: "생딸기라떼\n6500원",
    experiment14: mode,
    usage: {},
    stage: () => {},
    save: (k, v) => (log[k] = v),
    recovered: JSON.stringify(raw),
    send: () => assert.fail(),
    deliver: (r) => r,
  })
  return { request, log }
}
test("동일 기획에서 지식 입력만 다르고 문구·생성 옵션은 같다", async () => {
  const [b, c] = await Promise.all(["B", "C"].map((m) => render(m)))
  assert.deepEqual(b.request, c.request)
  const { prompt, image_urls } = b.request.body
  assert.equal(image_urls, undefined)
  assert.match(prompt, /collage/)
  assert.match(prompt, /6500원/)
  assert.doesNotMatch(prompt, /quarter|고운빛|REF-/)
  const input = (x) => JSON.parse(x.log["direction.json"].input)
  const { principles, ...rest } = input(c)
  assert.equal(principles.length, 3)
  assert.deepEqual(input(b), { ...rest, principles: [] })
})
test("공간 반복과 허위 재료는 이미지 요청 전에 차단", async () => {
  await assert.rejects(
    render("B", {
      ...plan,
      concepts: plan.concepts.map((c) => ({ ...c, spatialMove: "center" })),
    }),
  )
  await assert.rejects(
    render("B", {
      ...plan,
      design: { ...plan.design, composition: "Add milk foam and syrup" },
    }),
  )
})
test("비용 미확인·잔액 부족 시 차단", () => {
  const dir = mkdtempSync(join(tmpdir(), "click14-"))
  const p = join(dir, "latte", "B")
  mkdirSync(p, { recursive: true })
  assert.throws(() => budget(dir, ["latte"]))
  for (const cost of [null, 0.85]) {
    writeFileSync(
      join(p, "usage.json"),
      JSON.stringify({
        llmCalls: 1,
        imageCalls: 1,
        falLlmCostUSD: 0.01,
        falCostUSD: cost,
      }),
    )
    assert.throws(() => budget(dir, ["latte"]))
  }
})
