import test from "node:test"
import assert from "node:assert/strict"
import {
  createTransport,
  falHelium,
  falOpenRouterProfile,
  loadSettings,
} from "./transport.mjs"
import { createLive } from "./live.mjs"
import { sample } from "./fixture.mjs"
import { layeredSchema } from "./typography.mjs"
import {
  copy as pressCopy,
  instructions as pressInstructions,
  schema as pressSchema,
} from "./press/brief.mjs"

const config = {
  provider: "fal-openrouter",
  model: falHelium,
  fal: "offline",
}
const answer = (content, usage = {}) =>
  Response.json({
    choices: [{ message: { role: "assistant", content } }],
    usage,
  })

test("fal is the default provider and Helium model is fixed", () => {
  const settings = loadSettings({})
  assert.equal(settings.provider, "fal-openrouter")
  assert.equal(settings.model, falHelium)
  assert.equal(settings.google, undefined)
  assert.deepEqual(falOpenRouterProfile("gemini-helium"), {
    model: falHelium,
    reasoningEffort: "minimal",
  })
  assert.throws(() => falOpenRouterProfile("google/another-model"))
})

test("direct Google requests are blocked unless a test transport is injected", async () => {
  const io = createTransport({
    provider: "google-direct-legacy",
    model: "gemini-helium",
    google: "offline",
  })
  await assert.rejects(
    io.plan("system", "user", { type: "object" }, { llmCalls: 0 }),
    /직접 Google API 요청은 비활성화/,
  )
})

test("live readiness requires the fal key, not a Google key", async () => {
  const calls = []
  const config = {
    provider: "fal-openrouter",
    model: falHelium,
    mode: "live",
    fal: "",
    google: "unused",
    llmLimit: 1,
    imageLimit: 1,
  }
  const ready = createLive(
    { ...config, fal: "offline", google: undefined },
    {
      send: async (...args) => {
        calls.push(args)
        throw Error("request should not run")
      },
    },
  )
  const api = createLive(config, {
    send: async (...args) => {
      calls.push(args)
      throw Error("request should not run")
    },
  })

  assert.equal(ready.status().ready, true)
  assert.equal(api.status().provider, "fal-openrouter")
  assert.equal(api.status().ready, false)
  await assert.rejects(api.run(sample), /FAL_KEY/)
  assert.equal(calls.length, 0)
})

test("text generation uses fal credentials and reports provider usage", async () => {
  let request
  const usage = { llmCalls: 0 }
  const io = createTransport(config, async (url, options) => {
    request = { url, options, body: JSON.parse(options.body) }
    return answer("OK", {
      prompt_tokens: 17,
      completion_tokens: 3,
      total_tokens: 20,
      cost: 0.00012,
    })
  })

  assert.equal(await io.generateText("system prompt", "user prompt", usage), "OK")
  assert.equal(
    request.url,
    "https://fal.run/openrouter/router/openai/v1/chat/completions",
  )
  assert.equal(request.options.headers.Authorization, "Key offline")
  assert.deepEqual(request.body.messages, [
    { role: "system", content: "system prompt" },
    { role: "user", content: "user prompt" },
  ])
  assert.equal(request.body.model, falHelium)
  assert.equal(request.body.max_tokens, 64)
  assert.equal(request.body.reasoning_effort, "minimal")
  assert.equal(request.body.response_format, undefined)
  assert.equal(usage.llmCalls, 1)
  assert.equal(usage.llmProvider, "fal-openrouter")
  assert.equal(usage.llmModel, falHelium)
  assert.equal(usage.input, 17)
  assert.equal(usage.output, 3)
  assert.equal(usage.falLlmCostUSD, 0.00012)
})

test("structured planning uses JSON Schema and parses the response", async () => {
  let body
  const schema = {
    type: "object",
    properties: { ok: { type: "boolean" } },
    required: ["ok"],
    additionalProperties: false,
  }
  const io = createTransport(config, async (_url, options) => {
    body = JSON.parse(options.body)
    return answer('{"ok":true}', {
      prompt_tokens: 11,
      completion_tokens: 4,
      total_tokens: 15,
      cost: 0.0002,
    })
  })

  assert.deepEqual(
    await io.plan("designer system", [{ type: "text", text: "brief" }], schema, {
      llmCalls: 0,
    }),
    { ok: true },
  )
  assert.equal(body.response_format.type, "json_schema")
  assert.equal(body.response_format.json_schema.strict, true)
  assert.deepEqual(body.response_format.json_schema.schema, schema)
  assert.deepEqual(body.messages[0], {
    role: "system",
    content: "designer system",
  })
})

test("diagnostic D and press C share fal transport but send different schemas", async () => {
  const requests = []
  const send = async (url, options) => {
    requests.push({ url, options, body: JSON.parse(options.body) })
    return answer('{"ok":true}')
  }
  const diagnostic = createTransport(config, send)
  const press = createTransport(config, send)

  await diagnostic.plan("diagnostic system", "diagnostic input", layeredSchema, {
    llmCalls: 0,
  })
  await press.plan(
    pressInstructions("graphic"),
    JSON.stringify({ facts: { product: "딸기라떼", price: "6,500원", launch: "NEW MENU" }, creativeCopy: pressCopy }),
    pressSchema,
    { llmCalls: 0 },
  )

  assert.equal(requests.length, 2)
  for (const { url, options, body } of requests) {
    assert.equal(url, "https://fal.run/openrouter/router/openai/v1/chat/completions")
    assert.equal(options.method, "POST")
    assert.equal(options.headers.Authorization, "Key offline")
    assert.equal(body.model, falHelium)
    assert.equal(body.max_tokens, 4096)
    assert.equal(body.reasoning_effort, "minimal")
    assert.equal(body.stream, false)
    assert.equal(body.response_format.type, "json_schema")
    assert.equal(body.response_format.json_schema.strict, true)
    assert.equal(body.image_urls, undefined)
  }
  assert.notDeepEqual(
    requests[0].body.response_format.json_schema.schema,
    requests[1].body.response_format.json_schema.schema,
  )
})

test("fal planning failures retain safe provider metadata without the error body", async () => {
  const privateMessage = "FAL_KEY=must-not-be-recorded"
  const usage = { llmCalls: 0 }
  let calls = 0
  const io = createTransport(config, async () => {
    calls++
    return Response.json(
      {
        error: { code: 403, type: "permission_denied", message: privateMessage },
        request_id: "req-12345678",
      },
      { status: 403, headers: { "x-fal-request-id": "req-12345678" } },
    )
  })

  await assert.rejects(io.plan("system", "user", { type: "object" }, usage), /HTTP 403/)

  assert.equal(calls, 1)
  assert.equal(usage.http, 403)
  assert.equal(usage.providerErrorCode, 403)
  assert.equal(usage.providerErrorType, "permission_denied")
  assert.equal(usage.requestId, "req-12345678")
  assert.equal(usage.failureStage, "helium-planning")
  assert.equal(JSON.stringify(usage).includes(privateMessage), false)
})

test("fal error metadata drops unrecognized codes and unsafe request IDs", async () => {
  const privateValue = "FAL_KEY_secret_value"
  const usage = { llmCalls: 0 }
  const io = createTransport(config, async () =>
    Response.json(
      {
        error: { code: privateValue, type: privateValue, message: privateValue },
        request_id: privateValue,
      },
      { status: 403, headers: { "x-fal-request-id": privateValue } },
    ),
  )

  await assert.rejects(io.plan("system", "user", { type: "object" }, usage), /HTTP 403/)

  assert.equal(usage.providerErrorCode, null)
  assert.equal(usage.providerErrorType, null)
  assert.equal(usage.requestId, null)
  assert.equal(JSON.stringify(usage).includes(privateValue), false)
})

test("fal image_urls carries image input and rejects unsupported documents", async () => {
  let body
  let calls = 0
  const io = createTransport(config, async (_url, options) => {
    calls++
    body = JSON.parse(options.body)
    return answer("image described")
  })

  assert.equal(
    await io.generateText(
      "analyze",
      [
        { type: "text", text: "Describe this image." },
        { type: "image", mime_type: "image/png", data: "aGVsbG8=" },
      ],
      { llmCalls: 0 },
    ),
    "image described",
  )
  assert.deepEqual(body.image_urls, ["data:image/png;base64,aGVsbG8="])
  await assert.rejects(
    io.plan("analyze", [{ type: "document", mime_type: "application/pdf" }], {
      type: "object",
    }, { llmCalls: 0 }),
    /PDF 등 문서 첨부/,
  )
  assert.equal(calls, 1)
})
