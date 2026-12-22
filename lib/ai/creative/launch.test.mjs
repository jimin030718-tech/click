import test from "node:test"
import assert from "node:assert/strict"
import { create, studioResult } from "./engine.ts"
import { analyze, Mock } from "./provider.ts"
import { prepareReview, reviewProposal } from "./modelReview.ts"
const memo =
  "이번에 우리 카페에서 딸기라떼를 새로 출시했어. 가격은 6500원이고 생딸기를 사용해. 매장 입구에 붙일 홍보 포스터 만들어줘."
const run = (text = memo, edits = [], photos = []) =>
  create({ memo: text, edits, photos, docs: [] }, "2026-12-22T08:00:00+09:00")
const photo = { id: "photo1", role: "food", ratio: 1.2 }
test("first user report: classification, facts, actual rendered strings and hierarchy", () => {
  const r = run()
  assert.deepEqual(r.goals, ["신메뉴 출시"])
  assert.equal(r.product.price.value, 6500)
  assert.equal(r.product.placement, "매장 입구")
  assert.equal(r.product.ingredient.value, "생딸기")
  const page = studioResult(r).design.pages[0]
  const roles = Object.fromEntries(page.map((b) => [b.role, b.text]))
  assert.deepEqual(roles, {
    title: "딸기라떼",
    badge: "NEW MENU",
    price: "6,500원",
    copy: "생딸기로 즐기는 한 잔",
  })
  assert.ok(page[0].size > page.find((b) => b.role === "price").size)
  assert.deepEqual(r.design.quality.errors, [])
  assert.equal(r.publishable, false)
  assert.equal(r.reviewStatus, "draft")
  assert.doesNotMatch(
    JSON.stringify(studioResult(r)),
    /매장 입구|우리 카페|만들어줘|사용해|원산지|국내산|할인|기간|facts/,
  )
})
test("alternate bakery product and no invented price", () => {
  const r = run("베이커리에서 단팥빵을 출시했어요. 팥을 사용해요.")
  assert.equal(r.blocks[0].text, "단팥빵")
  assert.equal(r.blocks.at(-1).text, "팥으로 즐기는 한 입")
  assert.equal(r.product.price, undefined)
})
test("one asset occupies a dedicated area, references are not products", () => {
  const r = run(memo, [], [
    photo,
    { ...photo, id: "photo2", role: "reference" },
  ])
  assert.equal(r.design.composition, "product-photo")
  assert.deepEqual(
    r.design.pages
      .flat()
      .filter((b) => b.role === "photo")
      .map((b) => b.id),
    ["photo1"],
  )
  assert.deepEqual(r.design.quality.errors, [])
})
test("editing a price preserves product and changes numeric fact", () => {
  const r = run(memo, ["가격만 8500원으로 변경", "영어 문구 빼줘"])
  assert.equal(r.product.price.value, 8500)
  assert.deepEqual(
    r.blocks.map((b) => b.text),
    ["딸기라떼", "생딸기로 즐기는 한 잔", "8,500원"],
  )
  assert.equal(r.facts[1].prices[0], 6500)
})
test("conflict does not render any content", () =>
  assert.equal(
    studioResult(run("신메뉴 두유 4000원 또는 5000원")).design,
    undefined,
  ))
test("conditional promotions are not flattened to product ads", () => {
  assert.equal(
    run("신메뉴 우동 8000원. 포장만 10% 할인").contentMode,
    "general",
  )
})
const gate = {
  authenticate: async () => "tester",
  assertOwnedAndAllowed: async () => {},
  reserveOnce: async () => {},
}
test("approved image bytes go only to injected mock after ownership check", async () => {
  const provider = new Mock()
  let verified = false
  provider.infer = async (_, data, format, images) => {
    assert.equal(images[0].id, "photo1")
    assert.ok(verified)
    return new Mock().infer()
  }
  await analyze(
    provider,
    [{ id: "photo1", text: "" }],
    {
      ...gate,
      assertOwnedAndAllowed: async () => {
        verified = true
      },
    },
    "example1",
    {
      readApproved: async () => ({
        bytes: new Uint8Array([1]),
        mime: "image/png",
      }),
    },
  )
})
test("reject invented fact with authentic quote", async () => {
  const provider = new Mock()
  const result = await provider.infer()
  result.prices = [
    { source: "memo", quote: "6500원", value: "9000원", confidence: 1 },
  ]
  provider.infer = async () => result
  await assert.rejects(
    analyze(provider, [{ id: "memo", text: memo }], gate, "example2"),
  )
})
test("model layout cannot inject text, move off page or invent assets", async () => {
  const r = run()
  const refs = r.design.candidates.map((c) => c.profile)
  const check = (blocks, direction) =>
    reviewProposal(r.product, [], refs, { blocks, direction })
  const d = r.design.direction
  assert.equal(check(r.blocks, d).publishable, false)
  assert.throws(() =>
    check([{ ...r.blocks[0], text: "유기농" }, ...r.blocks.slice(1)], d),
  )
  assert.throws(() =>
    check(r.blocks, { ...d, reference: "https://example.org" }),
  )
  assert.throws(() =>
    check(r.blocks, {
      ...d,
      positions: d.positions.map((b) => ({ ...b, x: -1 })),
    }),
  )
  assert.throws(() =>
    check(r.blocks, {
      ...d,
      positions: d.positions.map((b) => ({ ...b, y: 100 })),
    }),
  )
  const brief = await new Mock().infer()
  assert.throws(() => prepareReview(brief, r.product, [], refs))
})
test("alternate valid coordinates are accepted only for review", async () => {
  const draft = run()
  const refs = draft.design.candidates.map((c) => c.profile)
  const mock = new Mock()
  const data = await mock.infer()
  for (const [key, value] of Object.entries({
    products: "딸기라떼",
    prices: "6500원",
    ingredients: "생딸기",
    goals: "신메뉴 출시",
  })) {
    data[key] = [
      {
        source: "memo",
        quote: key === "goals" ? "새로 출시" : value,
        value,
        confidence: 1,
      },
    ]
  }
  mock.infer = async () => data
  const checked = await analyze(
    mock,
    [{ id: "memo", text: memo }],
    gate,
    "example3",
  )
  const context = prepareReview(checked.result, draft.product, [], refs)
  assert.equal(context.data.blocks.length, 4)
  assert.doesNotMatch(JSON.stringify(context.data), /우리 카페에서/)
  const direction = structuredClone(draft.design.direction)
  direction.positions.find((b) => b.id === "amount").y = 580
  const preview = reviewProposal(draft.product, [], refs, {
    blocks: draft.blocks,
    direction,
  })
  assert.equal(preview.page.find((b) => b.id === "amount").y, 580)
  assert.equal(preview.reviewOnly, true)
  data.prices[0].value = "7400원"
  assert.throws(() => prepareReview(data, draft.product, [], refs))
})
test("unowned photos never reach media reader or provider", async () => {
  let called = false
  await assert.rejects(
    analyze(
      {
        mode: "model",
        infer: async () => {
          called = true
        },
      },
      [{ id: "photo1", text: "" }],
      {
        ...gate,
        assertOwnedAndAllowed: async () => {
          throw Error("owner")
        },
      },
      "example4",
      {
        readApproved: async () => {
          called = true
        },
      },
    ),
  )
  assert.equal(called, false)
})
test("optional copy does not invent ingredients", () => {
  const r = run("신메뉴 흑임자 크림 라떼 7천원")
  assert.equal(r.product.product.value, "흑임자 크림 라떼")
  assert.equal(r.product.price.value, 7000)
  assert.ok(!r.blocks.some((b) => b.role === "copy"))
})
