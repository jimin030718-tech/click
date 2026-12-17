// Server request boundary shared by paid AI routes.
export class AiRequestError extends Error {
  readonly status: 400 | 413 | 415

  constructor(status: 400 | 413 | 415, message: string) {
    super(message)
    this.status = status
  }
}

export async function readAiJson(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const contentType = request.headers.get("content-type") ?? ""
  const encoding = request.headers.get("content-encoding")
  const length = request.headers.get("content-length")
  const declared = length === null ? undefined : Number(length)

  if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i.test(contentType) ||
      (encoding !== null && encoding.toLowerCase() !== "identity")) {
    void request.body?.cancel().catch(() => {})
    throw new AiRequestError(415, "UTF-8 JSON 요청만 받을 수 있어요.")
  }
  if (length !== null && !/^\d+$/.test(length)) {
    void request.body?.cancel().catch(() => {})
    throw new AiRequestError(400, "요청 길이가 올바르지 않아요.")
  }
  if (declared !== undefined && declared > maxBytes) {
    void request.body?.cancel().catch(() => {})
    throw new AiRequestError(413, "요청 데이터가 너무 커요.")
  }

  const reader = request.body?.getReader()
  if (!reader) throw new AiRequestError(400, "JSON 요청 본문이 필요해요.")
  const bytes = new Uint8Array(maxBytes)
  let received = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (received + value.byteLength > maxBytes) throw new AiRequestError(413, "요청 데이터가 너무 커요.")
      bytes.set(value, received)
      received += value.byteLength
    }
  } catch (error) {
    void reader.cancel().catch(() => {})
    if (error instanceof AiRequestError) throw error
    throw new AiRequestError(400, "요청 본문을 읽을 수 없어요.")
  } finally {
    reader.releaseLock()
  }

  if (declared !== undefined && received !== declared) {
    throw new AiRequestError(400, "요청 길이가 올바르지 않아요.")
  }
  let body: unknown
  try {
    body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, received)))
  } catch {
    throw new AiRequestError(400, "올바른 JSON 요청이 필요해요.")
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AiRequestError(400, "JSON 객체가 필요해요.")
  }
  return body as Record<string, unknown>
}

type OriginEnvironment = Readonly<Record<string, string | undefined>>

function parseOrigin(value: string) {
  if (!/^https?:\/\/[^/?#\\\s]+\/?$/i.test(value)) return undefined
  const url = URL.parse(value)
  return url && !url.username && !url.password ? url : undefined
}

function parseAuthOrigin(value: string) {
  const url = URL.parse(value)
  return url && !url.username && !url.password && !url.search && !url.hash
    ? parseOrigin(url.origin)
    : undefined
}

export function isTrustedAiOrigin(request: Request, env: OriginEnvironment = process.env): boolean {
  const rawOrigin = request.headers.get("origin")
  if (!rawOrigin) return false
  const origin = parseOrigin(rawOrigin)
  if (!origin || rawOrigin !== origin.origin) return false

  // Explicit configuration takes precedence over deployment defaults.
  const authUrl = env.AUTH_URL ?? env.NEXTAUTH_URL
  const trusted = env.AI_ALLOWED_ORIGINS !== undefined
    ? env.AI_ALLOWED_ORIGINS.split(",").map((value) => parseOrigin(value.trim()))
    : [
        ...(authUrl ? [parseAuthOrigin(authUrl)] : []),
        ...[env.VERCEL_URL, env.VERCEL_PROJECT_PRODUCTION_URL].filter(Boolean)
          .map((host) => parseOrigin(`https://${host}`)),
      ]
  if (trusted.some((url) => !url)) return false
  if (trusted.some((url) => url?.origin === origin.origin &&
      (origin.protocol === "https:" || env.NODE_ENV === "development"))) return true

  return env.AI_ALLOWED_ORIGINS === undefined && env.NODE_ENV === "development" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
}
