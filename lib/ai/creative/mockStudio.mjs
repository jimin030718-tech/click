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
startStudio(createLive({ ...mockConfig, layered, layerLimit: layered ? 2 : 0, ...checkMode }, { send }))
