export const reasons = {
  400: "요청 형식 · 필드와 스키마를 확인하세요.",
  401: "인증 실패 · 서버 키 설정을 확인하세요.",
  403: "접근 거부 · 모델 권한을 확인하세요.",
  404: "모델 또는 엔드포인트를 확인하세요.",
  422: "입력값을 확인하세요.",
  429: "사용량 한도 또는 잔액 · 프로젝트 할당량을 확인하세요.",
  500: "내부 서버 오류 · 서비스 상태를 확인하세요.",
  503: "서버 과부하 또는 일시 중단 · 복구를 기다리세요.",
  504: "응답 시간 초과 · 공급자 처리 내역을 확인하세요.",
}
export class Failure extends Error {
  constructor(message, usage, checks) {
    super(message)
    this.usage = usage
    // Relaxed experiment only: warnings and the saved folder of a blocked attempt.
    if (checks) this.checks = checks
  }
}
export async function readLive(response, progress = () => {}) {
  const http = response.ok
    ? ""
    : "CLICK HTTP " +
      response.status +
      " · " +
      (reasons[response.status] || "서버 상태를 확인하세요.") +
      " "
  const fail = (message) => {
    throw new Failure(http + message)
  }
  if (!response.body) fail("빈 응답")
  const reader = response.body.getReader()
  const decoder = new TextDecoder("utf-8", { fatal: true })
  let rest = "",
    result,
    done = false,
    seen = false
  function row(line) {
    if (!line.trim()) return
    seen = true
    let event
    try {
      event = JSON.parse(line)
    } catch {
      fail("응답 JSON 파싱 실패")
    }
    if (typeof event?.error === "string" && event.error)
      throw new Failure(
        http + event.error,
        event.usage,
        event.checkMode === "relaxed"
          ? { warnings: event.warnings, aesthetic: event.aesthetic }
          : undefined,
      )
    if (http) fail("")
    if (result || !event || typeof event !== "object")
      fail("이벤트 스키마 오류")
    if (typeof event.message === "string" && !("result" in event))
      return progress(event.message)
    const r = event.result
    if (
      !r?.usage?.remaining ||
      ![r.usage.llmCalls, r.usage.imageCalls, r.usage.elapsedMs].every(
        Number.isFinite,
      ) ||
      !(
        (typeof r.question === "string" && r.question) ||
        (r.report && typeof r.report === "object") ||
        typeof r.comparison === "string" ||
        (typeof r.image === "string" && Array.isArray(r.design?.pages))
      )
    )
      fail("결과 스키마 검증 실패")
    result = r
  }
  try {
    const json = response.headers
      .get("content-type")
      ?.includes("application/json")
    while (!done) {
      const chunk = await reader.read()
      done = chunk.done
      rest += decoder.decode(chunk.value, { stream: !done })
      if (json) continue
      const lines = rest.split("\n")
      rest = lines.pop()
      for (const line of lines) row(line)
    }
    row(rest)
    if (!result) fail(seen ? "스트림 종료 · 결과 누락" : "빈 응답")
    return result
  } catch (e) {
    if (e instanceof Failure) throw e
    fail("스트림 읽기 실패")
  } finally {
    if (!done) reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export async function decodeImage(src, ImageType = Image) {
  try {
    const image = new ImageType()
    image.src = src
    await image.decode()
    return image
  } catch {
    throw new Failure("이미지 디코딩 실패 · 결과 PNG를 확인하세요.")
  }
}

export async function withBusy(studio, run) {
  studio.inert = true
  try {
    return await run()
  } finally {
    studio.inert = false
  }
}
