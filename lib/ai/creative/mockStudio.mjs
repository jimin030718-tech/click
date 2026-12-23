// No credentials or external requests. No automatic fallback from live.
import "./loader.mjs"
import { mockConfig, offline, memo } from "./fixture.mjs"
process.env.NODE_ENV = "test"
const { startStudio } = await import("./server.mjs")
const { createLive } = await import("./live.mjs")
const layered = process.env.CLICK_MOCK_LAYERED === "1"
const send = layered ? await (await import("./layeredFixture.mjs")).createLayeredFixture() : offline
console.log(layered ? "TEST 01 분리 모의 테스트 · 색상 도형 사용 · 무과금" : "TEST 01 전용 모의 응답 · 사진 대신 CLICK 로고 · 과금 없음", memo)
// CLICK_CHECK_MODE=relaxed shows the aesthetic experiment panel (mock results go to .tmp-aesthetic/).
const checkMode = process.env.CLICK_CHECK_MODE === "relaxed" ? { checkMode: "relaxed" } : {}
// Mock only: pace replies so the studio loading card looks like a real run.
// Each provider reply waits 1–2s and progress lines are at least 1.2s apart.
// CLICK_MOCK_DELAY=0 turns pacing off.
const paced = process.env.CLICK_MOCK_DELAY !== "0"
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const slowSend = async (url, options) => {
  await sleep(1000 + Math.random() * 1000)
  return send(url, options)
}
const live = createLive(
  { ...mockConfig, layered, layerLimit: layered ? 2 : 0, ...checkMode },
  { send: paced ? slowSend : send },
)
startStudio(
  paced
    ? {
        status: live.status,
        async run(req, progress) {
          let queue = Promise.resolve()
          const spaced = (message) => {
            queue = queue.then(() => progress(message)).then(() => sleep(1200 + Math.random() * 800))
          }
          try {
            return await live.run(req, spaced)
          } finally {
            await queue
          }
        },
      }
    : live,
)
