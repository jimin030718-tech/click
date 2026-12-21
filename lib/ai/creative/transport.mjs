import { AI_GENERATE_MODEL, AI_ENHANCE_MODEL } from "../config.ts"
import { isResultPng } from "../validateResultPng.ts"
import { downloadFalResult } from "../downloadFalResult.ts"
import { parseEnv } from "node:util"
import { readFileSync, existsSync } from "node:fs"

export class StudioError extends Error {}
export function ensure(ok, message = "AI 응답 형식을 확인할 수 없습니다.") {
  if (!ok) throw new StudioError(message)
}
export const helium = "gemini-helium"
export function loadSettings(env = process.env) {
  const file = new URL("../../../.env.local", import.meta.url)
  const local = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {}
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
  return {
    mode: settings.CLICK_AI_MODE || "rules",
    google:
      settings.GEMINI_API_KEY ||
      settings.GOOGLE_API_KEY ||
      fallback.GEMINI_API_KEY ||
      fallback.GOOGLE_API_KEY,
    fal: settings.FAL_KEY || fallback.FAL_KEY,
    llmLimit: limit("CLICK_APPROVED_LLM_CALLS", 10),
    imageLimit: limit("CLICK_APPROVED_IMAGE_CALLS", 5),
  }
}
async function post(send, name, url, headers, body, timeout, max) {
  const signal = AbortSignal.timeout(timeout)
  try {
    const res = await send(url, {
      method: "POST",
      signal,
      redirect: "error",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    })
    const reason =
      {
        400: "요청 형식",
        401: "키 인증",
        403: "모델 접근 권한",
        404: "모델 또는 주소",
        422: "입력값",
        429: "한도 또는 잔액",
      }[res.status] || "공급자 오류"
    ensure(res.ok, name + " HTTP " + res.status + " · " + reason + " 확인 필요")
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
      throw new StudioError(name + " 시간 초과 · 과금 여부를 확인하세요.")
    throw new StudioError(
      name + (e instanceof SyntaxError ? " 응답 JSON 오류" : " 연결 실패"),
    )
  }
}
export function png(data) {
  ensure(
    typeof data === "string" &&
      data.length <= 16000000 &&
      /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(data),
    "PNG 데이터가 필요합니다.",
  )
  const bytes = Buffer.from(data.slice(22), "base64")
  ensure(isResultPng(bytes), "PNG 무결성 검사 실패")
  return bytes
}
export async function checkMask(photo, mask) {
  const base = png(photo),
    m = png(mask)
  ensure(
    base.subarray(16, 24).equals(m.subarray(16, 24)) &&
      m.readUInt32BE(16) <= 1600 &&
      m.readUInt32BE(20) <= 1600,
    "마스크 크기 오류",
  )
  const { default: sharp } = await import("sharp")
  const bytes = await sharp(m, { limitInputPixels: 2560000 })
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
export function createTransport(config, send = fetch) {
  return {
    async plan(system, input, schema, usage) {
      usage.llmCalls++
      usage.llm = helium
      const r = await post(
        send,
        "Gemini",
        "https://generativelanguage.googleapis.com/v1beta/interactions",
        { "x-goog-api-key": config.google, "Api-Revision": "2026-05-20" },
        {
          model: helium,
          system_instruction: system,
          input,
          generation_config: {
            thinking_level: "minimal",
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
      )
      const u = r.usage || {}
      const count = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : null)
      usage.input = count(u.total_input_tokens)
      usage.output = count(u.total_output_tokens)
      usage.thought = count(u.total_thought_tokens)
      if (usage.input !== null && usage.output !== null)
        usage.llmEstimateUSD =
          (usage.input * 1.5 + (usage.output + (usage.thought ?? 0)) * 7.5) /
          1e6
      ensure(
        r.status === "completed" && Array.isArray(r.steps),
        "Gemini 생성 미완료 또는 차단",
      )
      const text = r.steps
        .filter((s) => s.type === "model_output")
        .at(-1)
        ?.content?.filter((p) => p.type === "text")
        .map((p) => p.text)
        .join("")
      ensure(text, "Gemini 텍스트 결과 없음")
      try {
        return JSON.parse(text)
      } catch {
        throw new StudioError("Gemini 구조화 응답 JSON 오류")
      }
    },
    async image(prompt, photo, usage, { mask, transparent = false } = {}) {
      const { model, input } = photo ? AI_ENHANCE_MODEL : AI_GENERATE_MODEL
      if (photo) png(photo)
      if (mask) await checkMask(photo, mask)
      usage.imageCalls++
      usage.imageModel = model
      usage.resolution = "1K"
      const r = await post(
        send,
        "fal",
        "https://fal.run/" + model,
        { Authorization: "Key " + config.fal },
        {
          ...input,
          prompt,
          aspect_ratio: "1:1",
          resolution: "1K",
          num_images: 1,
          thinking_level: "minimal",
          limit_generations: true,
          sync_mode: true,
          output_format: "png",
          background: transparent ? "transparent" : "opaque",
          ...(photo ? { image_urls: [photo] } : {}),
          ...(mask ? { mask_url: mask } : {}),
        },
        120000,
        20000000,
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
        ensure(send === fetch, "모의 요청의 외부 다운로드 차단")
        try {
          bytes = (await downloadFalResult(url, { maxBytes: 12000000 })).bytes
        } catch {
          throw new StudioError("fal 결과 주소 또는 PNG 검증 실패")
        }
      }
      usage.pixels = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
      return "data:image/png;base64," + bytes.toString("base64")
    },
  }
}
