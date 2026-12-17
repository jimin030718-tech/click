import { resolve4 } from "node:dns/promises"
import { get } from "node:https"
import type { IncomingHttpHeaders } from "node:http"
import { BlockList, isIPv4 } from "node:net"
import { isResultPng } from "./validateResultPng"

const blockedAddresses = new BlockList()
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 3], ["168.63.129.16", 32],
] as const) blockedAddresses.addSubnet(address, prefix)

type FailureCode = "INVALID_URL" | "DNS_FAILED" | "BLOCKED_ADDRESS" | "TIMEOUT" | "UPSTREAM_ERROR" |
  "REDIRECT" | "TOO_LARGE" | "BAD_LENGTH" | "INVALID_IMAGE"

export class FalResultDownloadError extends Error {
  readonly code: FailureCode

  constructor(code: FailureCode) {
    super(code)
    this.name = "FalResultDownloadError"
    this.code = code
  }
}

type DownloadResponse = {
  statusCode?: number
  headers: IncomingHttpHeaders
  body: AsyncIterable<Uint8Array>
}

type DownloadTransport = {
  resolve: (hostname: string) => Promise<string[]>
  get: (url: URL, address: string, signal: AbortSignal) => Promise<DownloadResponse>
}

const transport: DownloadTransport = {
  resolve: resolve4,
  get(url, address, signal) {
    return new Promise((resolve, reject) => {
      // Pin the vetted IPv4 address while retaining the provider hostname for TLS and HTTP.
      const request = get({
        hostname: address,
        servername: url.hostname,
        rejectUnauthorized: true,
        path: url.pathname + url.search,
        headers: { Host: url.hostname, Accept: "image/png", "Accept-Encoding": "identity" },
        agent: false,
        signal,
      }, (response) => {
        // Aborting a response rejected at the header stage can emit an error before iteration starts.
        response.on("error", () => {})
        resolve({ statusCode: response.statusCode, headers: response.headers, body: response })
      })
      request.once("error", reject)
    })
  },
}

function parseResultUrl(value: unknown): URL {
  const url = typeof value === "string" && value.length <= 8192 && !/[\s\\]/.test(value)
    ? URL.parse(value)
    : null
  if (!url || url.protocol !== "https:" || url.username || url.password || url.port || url.hash) {
    throw new FalResultDownloadError("INVALID_URL")
  }
  // fal's generated files CDN and the example output bucket in the BiRefNet contract.
  const falCdn = /^(?:v[0-9]+[a-z]?\.)?fal\.media$/.test(url.hostname) && url.pathname.startsWith("/files/")
  const falExamples = url.hostname === "storage.googleapis.com" &&
    /^\/falserverless\/example_outputs\/[a-zA-Z0-9._/-]+$/.test(url.pathname)
  if (!falCdn && !falExamples) throw new FalResultDownloadError("INVALID_URL")
  return url
}

async function readResult(url: URL, signal: AbortSignal, client: DownloadTransport, maxBytes: number) {
  let addresses: string[]
  try {
    addresses = await client.resolve(url.hostname)
  } catch {
    throw new FalResultDownloadError("DNS_FAILED")
  }
  signal.throwIfAborted()
  if (!addresses.length || addresses.some((address) => !isIPv4(address) || blockedAddresses.check(address))) {
    throw new FalResultDownloadError("BLOCKED_ADDRESS")
  }

  const response = await client.get(url, addresses[0], signal)
  const { statusCode, headers } = response
  if (statusCode && statusCode >= 300 && statusCode < 400) throw new FalResultDownloadError("REDIRECT")
  if (statusCode !== 200) throw new FalResultDownloadError("UPSTREAM_ERROR")
  if (typeof headers["content-type"] !== "string" ||
      headers["content-type"].split(";")[0].trim().toLowerCase() !== "image/png" ||
      (headers["content-encoding"] && headers["content-encoding"] !== "identity")) {
    throw new FalResultDownloadError("INVALID_IMAGE")
  }

  const length = headers["content-length"]
  if (length !== undefined && (typeof length !== "string" || !/^\d+$/.test(length))) {
    throw new FalResultDownloadError("BAD_LENGTH")
  }
  if (length !== undefined && Number(length) > maxBytes) throw new FalResultDownloadError("TOO_LARGE")

  const chunks: Buffer[] = []
  let received = 0
  for await (const chunk of response.body) {
    signal.throwIfAborted()
    received += chunk.byteLength
    if (received > maxBytes) throw new FalResultDownloadError("TOO_LARGE")
    if (length !== undefined && received > Number(length)) throw new FalResultDownloadError("BAD_LENGTH")
    chunks.push(Buffer.from(chunk))
  }
  if (length !== undefined && received !== Number(length)) throw new FalResultDownloadError("BAD_LENGTH")
  const bytes = Buffer.concat(chunks, received)
  if (!isResultPng(bytes)) throw new FalResultDownloadError("INVALID_IMAGE")
  return { bytes, contentType: "image/png" as const, extension: "png" as const }
}

/** Download a provider result from the fal SDK, never an input photo URL from the browser. */
export async function downloadFalResult(
  value: unknown,
  { client = transport, maxBytes = 32 * 1024 * 1024, timeoutMs = 12_000 } = {},
) {
  const url = parseResultUrl(value)
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = new FalResultDownloadError("TIMEOUT")
        reject(error)
        controller.abort(error)
      }, timeoutMs)
    })
    return await Promise.race([deadline, readResult(url, controller.signal, client, maxBytes)])
  } catch (error) {
    if (error instanceof FalResultDownloadError) throw error
    throw new FalResultDownloadError("UPSTREAM_ERROR")
  } finally {
    clearTimeout(timer)
    controller.abort()
  }
}
