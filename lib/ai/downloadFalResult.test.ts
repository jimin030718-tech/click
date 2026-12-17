import { deepStrictEqual, rejects, strictEqual } from "node:assert/strict"
import { test } from "node:test"
import { crc32, deflateSync } from "node:zlib"
import { downloadFalResult } from "./downloadFalResult"
import { AI_PHOTO_MODELS } from "./config"

const resultUrl = "https://v3b.fal.media/files/result.png"
const publicAddress = "8.8.8.8"

function pngChunk(type: string, data: Buffer) {
  const chunk = Buffer.alloc(12 + data.length)
  chunk.writeUInt32BE(data.length)
  chunk.write(type, 4, "ascii")
  data.copy(chunk, 8)
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4)
  return chunk
}

function png(width = 1, filtered = Buffer.from([0, 255, 0, 0, 255])) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(1, 4)
  header[8] = 8
  header[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(filtered)),
    pngChunk("IEND", Buffer.alloc(0)),
  ])
}

async function* chunks(...buffers: Buffer[]) {
  for (const buffer of buffers) yield buffer
}

type Transport = NonNullable<NonNullable<Parameters<typeof downloadFalResult>[1]>["client"]>
type FakeResponse = Awaited<ReturnType<Transport["get"]>>
const image = png()

function mockResponse(response: Partial<FakeResponse> = {}): Transport {
  return {
    resolve: async () => [publicAddress],
    get: async () => ({
      statusCode: 200,
      headers: { "content-type": "image/png", "content-length": String(image.length) },
      body: chunks(image.subarray(0, 10), image.subarray(10)),
      ...response,
    }),
  }
}

test("downloads and validates a PNG using the vetted address", async () => {
  const mock = mockResponse()
  const result = await downloadFalResult(resultUrl, { client: {
    resolve: async (hostname) => {
      strictEqual(hostname, "v3b.fal.media")
      return [publicAddress]
    },
    get: (url, address, signal) => {
      strictEqual(address, publicAddress)
      strictEqual(url.href, resultUrl)
      strictEqual(signal.aborted, false)
      return mock.get(url, address, signal)
    },
  } })
  deepStrictEqual(result, { bytes: image, contentType: "image/png", extension: "png" })
  await downloadFalResult("https://storage.googleapis.com/falserverless/example_outputs/birefnet-output.png", { client: mock })
})

test("rejects malformed URLs and untrusted origins before DNS or HTTP", async () => {
  const client: Transport = {
    resolve: () => { throw new Error("Unexpected DNS") },
    get: () => { throw new Error("Unexpected HTTP") },
  }
  for (const url of [null, "malformed", "https://localhost/x", "https://127.0.0.1/x",
    "https://[::1]/a", "https://169.254.169.254/a", "https://v3b.fal.media.example.com/files/x",
    "https://elsewhere.fal.media/files/x", "https://v3b.fal.media/other/x",
    "https://storage.googleapis.com/some-other-bucket/result.png",
    "https://storage.googleapis.com/falserverless/example_outputs/%2F..%2Fsecret",
    "http://v3b.fal.media/files/x", "https://v3b.fal.media:444/files/x",
    "https://name:password@v3b.fal.media/files/x", "https://v3b.fal.media/files/x#fragment"]) {
    await rejects(downloadFalResult(url, { client }), { code: "INVALID_URL" })
  }
})

test("rejects internal, reserved, metadata and mixed DNS responses", async () => {
  for (const records of [[], ["10.1.2.3"], ["127.0.0.1"], ["100.64.0.1"], ["169.254.169.254"],
    ["168.63.129.16"], ["192.0.2.1"], ["198.18.0.1"], ["240.0.0.1"], ["::ffff:127.0.0.1"],
    [publicAddress, "192.168.1.1"]]) {
    const client: Transport = {
      resolve: async () => records,
      get: () => { throw new Error("Unexpected HTTP") },
    }
    await rejects(downloadFalResult(resultUrl, { client }), { code: "BLOCKED_ADDRESS" })
  }
})

test("rejects redirect and provider failures without reading the body", async () => {
  async function* unreadBody(): AsyncGenerator<Buffer> { throw new Error("Unexpected body read") }
  await rejects(downloadFalResult(resultUrl, { client: mockResponse({
    statusCode: 302, headers: { location: "https://169.254.169.254/" }, body: unreadBody(),
  }) }), { code: "REDIRECT" })
  await rejects(downloadFalResult(resultUrl, { client: mockResponse({
    statusCode: 503, body: unreadBody(),
  }) }), { code: "UPSTREAM_ERROR" })
  await rejects(downloadFalResult(resultUrl, { client: {
    ...mockResponse(), get: async () => { throw new Error("private provider error") },
  } }), { code: "UPSTREAM_ERROR", message: "UPSTREAM_ERROR" })
})

test("enforces declared and streaming byte limits and rejects mismatches", async () => {
  await rejects(downloadFalResult(resultUrl, { client: mockResponse(), maxBytes: 8 }), { code: "TOO_LARGE" })
  await rejects(downloadFalResult(resultUrl, { client: mockResponse({
    headers: { "content-type": "image/png" },
  }), maxBytes: 8 }), { code: "TOO_LARGE" })
  for (const length of ["1", String(image.length + 1), "10, 20"]) {
    await rejects(downloadFalResult(resultUrl, { client: mockResponse({
      headers: { "content-type": "image/png", "content-length": length },
    }) }), { code: "BAD_LENGTH" })
  }
})

test("times out DNS, connection and incomplete bodies", async () => {
  const wait = new Promise<never>(() => {})
  await rejects(downloadFalResult(resultUrl, { client: { ...mockResponse(), resolve: () => wait }, timeoutMs: 10 }), { code: "TIMEOUT" })
  await rejects(downloadFalResult(resultUrl, { client: { ...mockResponse(), get: () => wait }, timeoutMs: 10 }), { code: "TIMEOUT" })
  let signal: AbortSignal | undefined
  async function* stalledBody() {
    yield image.subarray(0, 2)
    await new Promise<void>((resolve) => signal?.addEventListener("abort", () => resolve(), { once: true }))
  }
  await rejects(downloadFalResult(resultUrl, { client: {
    ...mockResponse(), get: async (_url, _address, requestSignal) => {
      signal = requestSignal
      return { statusCode: 200, headers: { "content-type": "image/png" }, body: stalledBody() }
    },
  }, timeoutMs: 10 }), { code: "TIMEOUT" })
  strictEqual(signal?.aborted, true)
})

test("requires a genuine bounded PNG and rejects mismatched, truncated or invalid content", async () => {
  for (const headers of [{ "content-type": "text/html" }, { "content-type": "image/svg+xml" },
    { "content-type": "image/png", "content-encoding": "gzip" }]) {
    await rejects(downloadFalResult(resultUrl, { client: mockResponse({ headers }) }), { code: "INVALID_IMAGE" })
  }
  for (const bad of [Buffer.from("<svg/>"), image.subarray(0, 8), image.subarray(0, -1),
    Buffer.concat([image, Buffer.from("extra")]), png(8193), png(1, Buffer.from([0, 1])), png(1, Buffer.from([5, 0, 0, 0, 0]))]) {
    await rejects(downloadFalResult(resultUrl, { client: mockResponse({
      headers: { "content-type": "image/png" }, body: chunks(bad),
    }) }), { code: "INVALID_IMAGE" })
  }
})

test("both deployed photo model settings still request PNG without a prompt", () => {
  deepStrictEqual(AI_PHOTO_MODELS, {
    "remove-bg": { model: "fal-ai/birefnet", input: { model: "General Use (Light)", output_format: "png" } },
    upscale: { model: "fal-ai/esrgan", input: { scale: 2, model: "RealESRGAN_x4plus", output_format: "png" } },
  })
})
