import { test } from "node:test"
import assert from "node:assert/strict"
import { create } from "./engine.ts"
import { analyze, Mock } from "./provider.ts"
const run = (edits = [], extra = {}) =>
  create(
    { memo: "라떼 5000원", photos: [], docs: [], edits, ...extra },
    "2026-12-21T09:00:00+09:00",
  )
test("edit price", () =>
  assert.equal(run(["가격만 8500원"]).blocks[1].text, "라떼 8,500원"))
test("restore", () =>
  assert.deepEqual(run(["가격만 8500원", "처음으로"]).blocks, run().blocks))
test("date", () =>
  assert.match(
    run(["날짜만 다음 주 금요일"], { memo: "12월 25일 휴무" }).blocks[1].text,
    /2027-01-01/,
  ))
test("warm keeps asset", () =>
  assert.ok(
    run(["따뜻하게"], { photos: [{ id: "photo1", role: "food", ratio: 1 }] })
      .design.pages.flat()
      .some((b) => b.id === "photo1"),
  ))
test("unknown path", () => assert.throws(() => run(["__proto__.가격 8000원"])))
test("external asset", () =>
  assert.throws(() =>
    run([], {
      photos: [{ id: "https://example.org", role: "food", ratio: 1 }],
    }),
  ))
test("duplicate", () =>
  assert.throws(() =>
    run([], { docs: Array(2).fill({ id: "doc1", text: "a" }) }),
  ))
test("limit", () => assert.throws(() => run([], { memo: "a".repeat(5001) })))
test("multiple prices", () =>
  assert.throws(() =>
    run(["가격만 3000원"], { memo: "라떼 4000원. 차 2000원" }),
  ))
const check = (p, auth = "u") =>
  analyze(
    p,
    [{ id: "memo", text: "차" }],
    { authenticate: async () => auth, reserveOnce: async () => {} },
    "request1",
  )
test("explicit mock", async () =>
  assert.equal((await check(new Mock())).mode, "mock"))
test("auth", () => assert.rejects(check(new Mock(), "")))
test("invalid schema", () => assert.rejects(check({ infer: () => ({}) })))
test("fabricated evidence", () =>
  assert.rejects(
    check({
      infer: async () => ({
        ...(await new Mock().infer()),
        store: [{ quote: "빵", value: "빵", confidence: 1, source: "memo" }],
      }),
    }),
  ))
