// phase12Local.mjs 가 켠 서버 안에서 가장 먼저 실행됩니다. 직접 실행하지 않습니다.
// Neon 도구는 DB 주소를 요청 머리글에 담아 보냅니다. 보내기 직전에 확인해 시험용이 아니면 막습니다.
const allowed = process.env.CLICK_PHASE12_DB_HOST
const send = globalThis.fetch
let announced = false

globalThis.fetch = async (input, init) => {
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
  const target = headers.get("neon-connection-string")
  if (target !== null) {
    const host = URL.parse(target)?.hostname.toLowerCase().replace("-pooler.", ".")
    if (!allowed || host !== allowed) {
      console.error("[Phase 12] 시험용이 아닌 DB 연결을 막았어요. Ctrl + C 로 서버를 끄세요.")
      throw new Error("시험용 DB가 아니에요.")
    }
    if (!announced) console.log("[Phase 12] 확인: 시험용 DB에 연결해요.")
    announced = true
  }
  return send(input, init)
}
