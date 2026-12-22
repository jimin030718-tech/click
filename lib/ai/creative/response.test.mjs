import test from "node:test"
import assert from "node:assert/strict"
import { readLive, reasons, decodeImage, withBusy } from "./response.mjs"
import { createLive } from "./live.mjs"
import { mockConfig, sample } from "./fixture.mjs"

const result = {
  question: "한글",
  usage: {
    llmCalls: 1,
    imageCalls: 0,
    elapsedMs: 5,
    remaining: { llm: 0, images: 1, layers: 0 },
  },
}
test("NDJSON without async iterator, single-byte chunks and no trailing newline", async () => {
  const bytes = new TextEncoder().encode(
    '{"message":"시작"}\r\n' + JSON.stringify({ result }),
  )
  const response = new Response(
    new ReadableStream({
      start(c) {
        for (const b of bytes) c.enqueue(Uint8Array.of(b))
        c.close()
      },
    }),
  )
  response.body[Symbol.asyncIterator] = undefined
  const events = []
  assert.deepEqual(await readLive(response, (m) => events.push(m)), result)
  assert.deepEqual(events, ["시작"])
})
for (const [body, pattern] of [
  ["", /빈 응답/],
  ["{", /JSON/],
  ["{}", /스키마/],
  ['{"message":"진행"}', /결과 누락/],
  ['{"result":{}}', /스키마/],
])
  test("stream " + body, () =>
    assert.rejects(readLive(new Response(body)), pattern),
  )
test("JSON HTTP error", () =>
  assert.rejects(
    readLive(Response.json({ error: "호출 제한" }, { status: 429 })),
    /429.*호출 제한/,
  ))
test("reader failure", () =>
  assert.rejects(
    readLive(
      new Response(
        new ReadableStream({
          start(c) {
            c.error(Error("secret"))
          },
        }),
      ),
    ),
    /읽기 실패/,
  ))
test("error before broken tail cancels reader", async () => {
  let canceled = false
  const r = new Response(
    new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode('{"error":"원인"}\n{'))
      },
      cancel() {
        canceled = true
      },
    }),
  )
  await assert.rejects(readLive(r), /원인/)
  assert.ok(canceled && !r.body.locked)
})
for (const status of [
  400,
  401,
  403,
  404,
  429,
  500,
  503,
  504,
  "timeout",
  "schema",
  "json",
]) {
  test("Gemini failure " + status, async () => {
    let calls = 0
    const live = createLive({ ...mockConfig, llmLimit: 1 }, {
      send: async () => {
        calls++
        if (status === "timeout")
          throw new DOMException("secret", "TimeoutError")
        if (status === "schema")
          return Response.json({
            status: "completed",
            steps: [
              { type: "model_output", content: [{ type: "text", text: "{}" }] },
            ],
          })
        if (status === "json") return new Response("bad")
        return Response.json(
          {
            error: {
              code: "secret",
              message: "Authorization secret data:image/png;base64,secret",
            },
          },
          { status },
        )
      },
    })
    await assert.rejects(live.run(sample), (e) => {
      assert.ok(!e.message.includes("secret"))
      assert.ok(
        e.message.includes(
          reasons[status] ||
            { timeout: "시간 초과", schema: "검증 실패", json: "JSON" }[status],
        ),
      )
      assert.equal(e.usage.llmCalls, 1)
      assert.equal(e.usage.imageCalls, 0)
      assert.equal(e.usage.remaining.llm, 0)
      return true
    })
    await assert.rejects(live.run({ ...sample, memo: "다른 요청" }), /횟수/)
    assert.equal(calls, 1)
  })
}

test("image decode error restores generation controls", async () => {
  const studio = { inert: false }
  await assert.rejects(
    withBusy(studio, () => {
      assert.equal(studio.inert, true)
      return decodeImage(
        "invalid",
        class {
          decode() {
            throw Error("secret")
          }
        },
      )
    }),
    /디코딩 실패/,
  )
  assert.equal(studio.inert, false)
})
test("HTTP 200 schema failure records provider status", async () => {
  const live = createLive(mockConfig, { send: async () => Response.json({}) })
  await assert.rejects(
    live.run(sample),
    (e) => e.usage.http === 200 && e.usage.imageCalls === 0,
  )
})
