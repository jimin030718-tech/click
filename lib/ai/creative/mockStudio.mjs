// No credentials or external requests. No automatic fallback from live.
import "./loader.mjs"
import { mockConfig, offline, memo } from "./fixture.mjs"
process.env.NODE_ENV = "test"
const { startStudio } = await import("./server.mjs")
const { createLive } = await import("./live.mjs")
console.log("TEST 01 전용 모의 응답 · 사진 대신 CLICK 로고 · 과금 없음", memo)
startStudio(createLive(mockConfig, { send: offline }))
