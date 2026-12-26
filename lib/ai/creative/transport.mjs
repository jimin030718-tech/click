import { reasons } from "./response.mjs"
import { AI_GENERATE_MODEL, AI_ENHANCE_MODEL } from "../config.ts"
import { isResultPng } from "../validateResultPng.ts"
import { downloadFalResult } from "../downloadFalResult.ts"
import { layerDescriptions, inspectLayers, fullCanvasRatio } from "./layeredArt.mjs"
import { parseEnv } from "node:util"
import { readFileSync, existsSync } from "node:fs"

export class StudioError extends Error {}
export function ensure(ok, message = "AI 응답 형식을 확인할 수 없습니다.") {
  if (!ok) throw new StudioError(message)
}
export const helium = "gemini-helium"
export const falHelium = "google/gemini-helium"
export function geminiProfile(model = helium, now = Date.now()) {
  switch (model) {
    case helium: return {model, thinking:"minimal", input:1.5, output:7.5}
    case "gemini-3.1-flash-lite": return {model, thinking:"minimal", input:0.25, output:1.5}
    case "gemini-3.8-flash": {
      const promo = now < Date.UTC(2027,0,1)
      return {model, thinking:"low", input:promo ? 0.75 : 1.5, output:promo ? 3.75 : 7.5}
    }
    case "gemini-3.5-flash":
      throw new StudioError("3.5 Flash는 3.6으로 자동 연결됩니다. 지원 모델을 직접 선택하세요.")
    default: throw new StudioError("CLICK_GEMINI_MODEL 설정을 확인하세요.")
  }
}
export function falOpenRouterProfile(model = falHelium) {
  if (model === helium) model = falHelium
  if (model !== falHelium)
    throw new StudioError("fal Helium 경로는 google/gemini-helium만 지원합니다.")
  return { model, reasoningEffort: "minimal" }
}
export function loadSettings(env = process.env) {
  const file = new URL(/* webpackIgnore: true */ "../../../.env.local", import.meta.url)
  const local = env === process.env && existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {}
  const settings = { ...local, ...env }
  // No scanning sibling projects. An optional explicit path supplies keys only.
  const path = settings.CLICK_SHARED_ENV
  const fallback =
    path && path.endsWith(".env.local") && existsSync(path)
      ? parseEnv(readFileSync(path, "utf8"))
      : {}
  const limit = (name, max) => {
    const n = Number(settings[name])
    return Number.isInteger(n) && n >= 0 && n <= max ? n : 0
  }
  const provider = settings.CLICK_LLM_PROVIDER || "fal-openrouter"
  ensure(
    provider === "fal-openrouter",
    "CLICK_LLM_PROVIDER는 fal-openrouter만 사용할 수 있습니다.",
  )
  let model = settings.CLICK_GEMINI_MODEL || falHelium
  if (model === helium) model = falHelium
  falOpenRouterProfile(model)
  return {
    provider,
    model,
    mode: settings.CLICK_AI_MODE || "rules",
    google:
      settings.GEMINI_API_KEY ||
      settings.GOOGLE_API_KEY ||
      fallback.GEMINI_API_KEY ||
      fallback.GOOGLE_API_KEY,
    fal: settings.FAL_KEY || fallback.FAL_KEY,
    llmLimit: limit("CLICK_APPROVED_LLM_CALLS", 10),
    imageLimit: limit("CLICK_APPROVED_IMAGE_CALLS", 5),
    layerLimit: limit("CLICK_APPROVED_LAYER_CALLS", 5),
    layered: settings.CLICK_CREATIVE_STYLE !== "photo",
    // Only the shell variable counts, so .env.local can never relax checks by accident.
    checkMode: env.CLICK_CHECK_MODE === "relaxed" ? "relaxed" : "strict",
  }
}
// Only return known categories. Provider messages can echo arbitrary inputs.
const safeProviderCodes = /^(invalid_request|failed_precondition|out_of_range|parameter_unknown|authentication|payment_required|model_not_found|already_exists|aborted|too_many_requests|cancelled|api_error|unimplemented|service_unavailable|invalid_argument|invalid_request_error|unauthenticated|permission_denied|not_found|resource_exhausted|rate_limit_exceeded|internal|unavailable|deadline_exceeded|api_key_invalid|quota_exceeded)$/i
export function providerReason(status, error) {
  const code = [error?.status,error?.code,error?.type].find(v =>
    typeof v === "string" && safeProviderCodes.test(v))
  const detail = /api key not valid|invalid api key/i.test(error?.message) ? "키 유효성" :
    /quota|rate limit/i.test(error?.message) ? "할당량 초과" :
    /schema/i.test(error?.message) ? "JSON Schema 확인" : ""
  return [code || (Number.isSafeInteger(error?.code) ? error.code : null), detail, reasons[status] || "공급자 상태를 확인하세요."].filter(Boolean).join(" · ")
}
function safeErrorField(value) {
  if (Number.isSafeInteger(value) && value >= 0 && value <= 9999) return value
  if (typeof value !== "string") return null
  if (/^\d{1,4}$/.test(value)) return Number(value)
  return safeProviderCodes.test(value) ? value : null
}
function safeRequestId(value) {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9.-]{7,63}$/.test(value)
    ? value
    : null
}
export async function post(send, name, url, headers, body, timeout, max, usage) {
  const signal = AbortSignal.timeout(timeout)
  try {
    const res = await send(url, {
      method: "POST",
      signal,
      redirect: "error",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    })
    if (usage) usage.http = res.status
    if (!res.ok) {
      let error
      let payload
      try {
        const chunks = []
        let size = 0
        for await (const chunk of res.body) {
          if ((size += chunk.length) > 65536) break
          chunks.push(chunk)
        }
        payload = JSON.parse(Buffer.concat(chunks))
        error = payload?.error ?? payload
      } catch { /* preserve HTTP status even for non-JSON errors */ }
      if (usage) {
        usage.providerErrorCode = safeErrorField(error?.code)
        usage.providerErrorType = safeErrorField(error?.type ?? error?.error_type)
        usage.requestId = safeRequestId(
          res.headers.get("x-fal-request-id") ??
          res.headers.get("x-request-id") ??
          res.headers.get("request-id") ??
          payload?.request_id ??
          payload?.requestId,
        )
      }
      throw new StudioError(name + " HTTP " + res.status + " · " + providerReason(res.status, error))
    }
    const chunks = []
    let length = 0
    for await (const chunk of res.body) {
      length += chunk.byteLength
      ensure(length <= max, name + " 응답 용량 초과")
      chunks.push(chunk)
    }
    return JSON.parse(Buffer.concat(chunks).toString())
  } catch (e) {
    if (e instanceof StudioError) throw e
    if (signal.aborted || e.name === "TimeoutError" || e.name === "AbortError")
      throw new StudioError(name + " 시간 초과 · 클라이언트 대기 제한 · 과금 여부를 확인하세요.")
    throw new StudioError(
      name + (e instanceof SyntaxError ? " 응답 JSON 오류" : " 연결 실패"),
    )
  }
}
export function png(data) {
  ensure(
    typeof data === "string" &&
      data.length <= 16000000 &&
      data.startsWith("data:image/png;base64,"),
    "PNG 데이터가 필요합니다.",
  )
  const bytes = Buffer.from(data.slice(22), "base64")
  ensure(bytes.toString("base64") === data.slice(22), "PNG 데이터가 필요합니다.")
  ensure(isResultPng(bytes), "PNG 무결성 검사 실패")
  return bytes
}
export async function checkMask(photo, mask) {
  const base = png(photo),
    m = png(mask)
  ensure(
    base.subarray(16, 24).equals(m.subarray(16, 24)) &&
      m.readUInt32BE(16) <= 2400 &&
      m.readUInt32BE(20) <= 2400 &&
      m.readUInt32BE(16) * m.readUInt32BE(20) <= 6000000,
    "마스크 크기 오류",
  )
  const { default: sharp } = await import("sharp")
  const bytes = await sharp(m, { limitInputPixels: 6000000 })
    .ensureAlpha()
    .raw()
    .toBuffer()
  let dark = false,
    light = false
  for (let i = 0; i < bytes.length; i += 4) {
    const v = bytes[i]
    ensure(
      (v === 0 || v === 255) &&
        v === bytes[i + 1] &&
        v === bytes[i + 2] &&
        bytes[i + 3] === 255,
      "불투명 흑백 마스크만 지원합니다.",
    )
    if (v === 0) dark = true
    else light = true
  }
  ensure(dark && light, "마스크에 편집 영역과 보호 영역이 모두 필요합니다.")
}
// 이미지 요청의 주소와 본문. 바로 기다리는 방식과 대기열 방식이 같은 내용을 보내도록 한 곳에서 만듭니다.
export function imageRequest(prompt, photo, { mask, transparent = false, fullCanvas = false, referencePhotos = [],
  aspectRatio = "1:1", thinkingLevel = "minimal" } = {}) {
  const imageUrls = [...(photo ? [photo] : []), ...referencePhotos]
  const { model, input } = imageUrls.length ? AI_ENHANCE_MODEL : AI_GENERATE_MODEL
  return {
    model,
    body: {
      ...input,
      prompt,
      aspect_ratio: fullCanvas ? fullCanvasRatio : aspectRatio,
      resolution: fullCanvas ? "2K" : "1K",
      num_images: 1,
      thinking_level: fullCanvas ? "high" : thinkingLevel,
      limit_generations: true,
      sync_mode: !fullCanvas,
      output_format: "png",
      background: transparent ? "transparent" : "opaque",
      ...(imageUrls.length ? { image_urls: imageUrls } : {}),
      ...(mask ? { mask_url: mask } : {}),
    },
  }
}
// 레이어 분리 요청. 위와 같은 이유로 한 곳에서 만듭니다.
export function separateRequest(source, parts) {
  return {
    model: "google/nano-banana-3/layer-decomposition",
    body: {
      image_url: source,
      layers: parts.map((layer) => layer.description),
      aspect_ratio: fullCanvasRatio,
      resolution: "2K",
      thinking_level: "high",
      sync_mode: false,
    },
  }
}
export function createTransport(config, send) {
  // Next may rebind global fetch while a provider request is pending.
  const remote = send === undefined || send === fetch
  send ??= fetch
  const provider = config.provider || "fal-openrouter"
  async function falCompletion(system, input, schema, usage, maxTokens = 4096, stage = "helium-planning") {
    usage.failureStage = stage
    const profile = falOpenRouterProfile(config.model)
    ensure(config.fal, "FAL_KEY가 설정되어 있지 않습니다.")
    const parts = Array.isArray(input) ? input : [{ type: "text", text: input }]
    const text = []
    const imageUrls = []
    for (const part of parts) {
      if (part?.type === "text" && typeof part.text === "string") {
        text.push(part.text)
      } else if (
        part?.type === "image" &&
        ["image/png", "image/jpeg", "image/webp"].includes(part.mime_type) &&
        typeof part.data === "string" &&
        /^[A-Za-z0-9+/]+={0,2}$/.test(part.data)
      ) {
        imageUrls.push(`data:${part.mime_type};base64,${part.data}`)
      } else {
        throw new StudioError(
          "fal Helium은 이미지 입력만 지원합니다. PDF 등 문서 첨부를 제거하세요.",
        )
      }
    }
    ensure(text.length > 0, "fal Helium에 전달할 텍스트가 없습니다.")
    const body = {
      model: profile.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: text.join("\n\n") },
      ],
      max_tokens: maxTokens,
      reasoning_effort: profile.reasoningEffort,
      stream: false,
      ...(schema
        ? {
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "click_design_plan",
                strict: true,
                schema,
              },
            },
          }
        : {}),
      ...(imageUrls.length ? { image_urls: imageUrls } : {}),
    }
    usage.llmCalls++
    usage.llmProvider = provider
    usage.llmModel = profile.model
    usage.llm = profile.model
    const response = await post(
      send,
      "fal OpenRouter",
      "https://fal.run/openrouter/router/openai/v1/chat/completions",
      {
        Authorization: "Key " + config.fal,
        "X-Fal-No-Retry": "1",
        // 배포에서는 메모와 사진이 fal 요청 기록(기본 90일)에 남지 않게 합니다.
        ...(config.keepRequests === false && { "X-Fal-Store-IO": "0" }),
      },
      body,
      60000,
      1500000,
      usage,
    )
    const counts = response.usage || {}
    const count = (value) =>
      Number.isSafeInteger(value) && value >= 0 ? value : null
    usage.input = count(counts.prompt_tokens)
    usage.output = count(counts.completion_tokens)
    usage.total = count(counts.total_tokens)
    usage.falLlmCostUSD =
      Number.isFinite(counts.cost) && counts.cost >= 0 ? counts.cost : null
    const choice = response.choices?.[0]
    ensure(
      !response.error &&
        !choice?.message?.refusal &&
        typeof choice?.message?.content === "string" &&
        choice.message.content.trim(),
      "fal Helium 응답 본문이 비어 있거나 거부되었습니다.",
    )
    delete usage.failureStage
    return choice.message.content
  }
  return {
    async generateText(
      system,
      input,
      usage,
      { maxTokens = 64, stage = "helium-text" } = {},
    ) {
      ensure(provider === "fal-openrouter", "텍스트 생성 공급자를 확인하세요.")
      ensure(
        Number.isSafeInteger(maxTokens) && maxTokens >= 1 && maxTokens <= 4096,
        "텍스트 출력 토큰 한도를 확인하세요.",
      )
      return falCompletion(
        system,
        input,
        undefined,
        usage,
        maxTokens,
        stage,
      )
    },
    async plan(system, input, schema, usage, onRaw) {
      if (provider === "fal-openrouter") {
        const text = await falCompletion(system, input, schema, usage)
        onRaw?.(text)
        try {
          return JSON.parse(text)
        } catch {
          usage.failureStage = "helium-plan-parse"
          throw new StudioError("fal Helium 구조화 응답 JSON 오류")
        }
      }
      ensure(
        send !== fetch,
        "직접 Google API 요청은 비활성화되어 있습니다. fal-openrouter를 사용하세요.",
      )
      const profile = geminiProfile(config.model)
      usage.llmCalls++
      usage.llm = profile.model
      const r = await post(
        send,
        "Gemini",
        "https://generativelanguage.googleapis.com/v1beta/interactions",
        { "x-goog-api-key": config.google, "Api-Revision": "2026-05-20" },
        {
          model: profile.model,
          system_instruction: system,
          input,
          generation_config: {
            thinking_level: profile.thinking,
            max_output_tokens: 4096,
          },
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema,
          },
        },
        60000,
        1500000,
        usage,
      )
      ensure(r && typeof r === 'object', 'Gemini 응답 스키마 오류')
      const u = r.usage || {}
      const count = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : null)
      usage.input = count(u.total_input_tokens)
      usage.output = count(u.total_output_tokens)
      usage.thought = count(u.total_thought_tokens)
      if (usage.input !== null && usage.output !== null)
        usage.llmEstimateUSD =
          (usage.input * profile.input + (usage.output + (usage.thought ?? 0)) * profile.output) /
          1e6
      if (r.error) throw new StudioError("Gemini 생성 실패 · " + providerReason(usage.http,r.error))
      ensure(
        r.status === "completed" && Array.isArray(r.steps),
        "Gemini 생성 미완료 또는 차단",
      )
      const text = r.steps
        .filter((s) => s?.type === "model_output")
        .at(-1)
        ?.content?.filter?.((p) => p?.type === "text")
        .map((p) => p.text)
        .join("")
      ensure(text, "Gemini 텍스트 결과 없음")
      try {
        return JSON.parse(text)
      } catch {
        throw new StudioError("Gemini 구조화 응답 JSON 오류")
      }
    },
    async image(prompt, photo, usage, { mask, transparent = false, fullCanvas = false, onSource, referencePhotos = [],
      aspectRatio = "1:1", thinkingLevel = "minimal", timeoutMs = 120000, seed } = {}) {
      ensure(Array.isArray(referencePhotos) && referencePhotos.length <= 2 && (!referencePhotos.length || fullCanvas),
        "참고 이미지 제한 초과")
      for (const reference of referencePhotos) png(reference)
      const { model, body } = imageRequest(prompt, photo,
        { mask, transparent, fullCanvas, referencePhotos, aspectRatio, thinkingLevel })
      if (seed !== undefined) {
        ensure(Number.isSafeInteger(seed) && seed >= 0, "seed 오류")
        body.seed = seed
      }
      if (photo) png(photo)
      if (mask) await checkMask(photo, mask)
      usage.imageCalls++
      delete usage.http
      usage.imageModel = model
      usage.resolution = fullCanvas ? "2K" : "1K"
      usage.failureStage = "nano-banana-3-image"
      const r = await post(
        send,
        "fal",
        "https://fal.run/" + model,
        { Authorization: "Key " + config.fal },
        body,
        fullCanvas ? 240000 : timeoutMs,
        20000000,
        usage,
      )
      usage.falCostUSD =
        Number.isFinite(r.usage?.cost) && r.usage.cost >= 0
          ? r.usage.cost
          : null
      ensure(
        r.images?.length === 1 && typeof r.images[0].url === "string",
        "fal 이미지 없음",
      )
      const url = r.images[0].url
      let bytes
      if (url.startsWith("data:")) bytes = png(url)
      else {
        ensure(remote, "모의 요청의 외부 다운로드 차단")
        try {
          bytes = (await downloadFalResult(url, { maxBytes: 12000000, timeoutMs: fullCanvas ? 25000 : 12000 })).bytes
        } catch {
          throw new StudioError("fal 결과 주소 또는 PNG 검증 실패")
        }
      }
      usage.pixels = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
      if (fullCanvas) {
        ensure(Math.abs(usage.pixels[0] / usage.pixels[1] - 0.75) <= 0.025 &&
          usage.pixels[0] * usage.pixels[1] <= 6000000 &&
          (!remote || usage.pixels[1] >= 1500),
          "전체 시각 소재의 비율 또는 해상도가 맞지 않습니다.")
        // Keep only server-validated provider URLs. The browser never supplies this URL.
        onSource?.(url)
      }
      delete usage.failureStage
      return "data:image/png;base64," + bytes.toString("base64")
    },
    async separate(original, source, usage, parts = layerDescriptions, capture, validate = inspectLayers) {
      const sourceBytes = png(original)
      ensure(typeof source === "string" && source.length <= 16000000 &&
        (source.startsWith("https://") || (source === original && (!remote || capture))),
        "보관된 생성 이미지 주소가 필요합니다.")
      usage.layerCalls++
      delete usage.http
      const { model, body } = separateRequest(source, parts)
      usage.layerModel = model
      usage.failureStage = "fal-layer-separation"
      const response = await post(send, "fal 레이어 분리",
        "https://fal.run/" + usage.layerModel,
        { Authorization: "Key " + config.fal },
        body,
        360000, 52000000, usage)
      usage.layerCostUSD = Number.isFinite(response.usage?.cost) &&
        response.usage.cost >= 0 ? response.usage.cost : null
      ensure(Array.isArray(response.layers) &&
        response.layers.length === parts.length,
        "fal 레이어 개수 오류")
      const buffers = []
      let total = 0
      for (const layer of response.layers) {
        ensure(layer && typeof layer.url === "string", "fal 레이어 주소 오류")
        let bytes
        if (layer.url.startsWith("data:")) bytes = png(layer.url)
        else {
          ensure(remote, "모의 요청의 외부 다운로드 차단")
          try {
            bytes = (await downloadFalResult(layer.url, { maxBytes: 12000000, timeoutMs: 25000 })).bytes
          } catch {
            throw new StudioError("fal 레이어 주소 또는 PNG 검증 실패")
          }
        }
        ensure(bytes.readUInt32BE(16) * bytes.readUInt32BE(20) <= 6000000 &&
          (!remote || bytes.readUInt32BE(20) >= 1500),
          "레이어 해상도 오류")
        total += bytes.length
        ensure(total <= 30000000, "레이어 전체 용량 초과")
        capture?.(bytes, buffers.length)
        buffers.push(bytes)
      }
      let metrics
      try {
        usage.layerDiagnostics = {}
        const checked = buffers.slice()
        metrics = await validate(sourceBytes, checked, usage.layerDiagnostics)
        if (checked[0].length > 12000000 || checked.reduce((n,b) => n+b.length,0) > 30000000 ||
            !isResultPng(checked[0])) throw Error("PNG 판독 오류")
        buffers.splice(0,buffers.length,...checked)
      } catch (error) {
        if (process.env.NODE_ENV === "development" && process.env.CLICK_LAYER_DIAGNOSTICS === "1")
          await import("./diagnostics.mjs").then(m=>m.capture(sourceBytes,buffers,usage.layerDiagnostics)).catch(()=>{})
        throw new StudioError("레이어 분리 검증 실패 · " +
          (error instanceof Error && ["크기 불일치", "배경 투명", "전경 알파 오류", "재합성 차이"].includes(error.message)
            ? error.message : "PNG 판독 오류") +
          " · 원본을 유지합니다.")
      }
      delete usage.failureStage
      return { metrics, layers: buffers.map((bytes, i) => ({
        id: parts[i].id,
        name: parts[i].name,
        image: "data:image/png;base64," + bytes.toString("base64"),
      })) }
    },
  }
}
