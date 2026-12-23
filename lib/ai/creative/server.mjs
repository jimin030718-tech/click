import "./loader.mjs"
import { createServer } from "node:http"
import { readFileSync } from "node:fs"
const { create, studioResult } = await import("./engine.ts")
const html = readFileSync(new URL("./preview.html", import.meta.url))
const { createLive } = await import("./live.mjs")
const { loadSettings, StudioError } = await import("./transport.mjs")
export function startStudio(live) {
  if (process.env.NODE_ENV === "development" && process.env.CLICK_LAYER_DIAGNOSTICS === "1") {
    const sweep = () => import("./diagnostics.mjs").then(m=>m.prune()).catch(()=>{})
    sweep()
    setInterval(sweep, 3600000).unref()
  }
  const port = Number(process.env.CLICK_PREVIEW_PORT || 4317)
  const host = "127.0.0.1:" + port
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store")
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob:; connect-src 'self'; frame-ancestors 'none'",
    )
    if (req.headers.host !== host) return res.writeHead(403).end()
    if (req.method === "GET" && req.url === "/mode")
      return res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify(live.status()))
    if (req.method === "GET" && req.url !== "/") {
      try {
        const { serveStudio } = await import("./studio.mjs")
        return serveStudio(req.url, res)
      } catch {
        return res
          .writeHead(503)
          .end("Run npm run build before opening the studio.")
      }
    }
    if (req.method === "GET" && req.url === "/")
      return res
        .writeHead(200, { "Content-Type": "text/html;charset=utf-8" })
        .end(html)
    if (
      !["/plan", "/studio-plan", "/live"].includes(req.url) ||
      req.method != "POST" ||
      req.headers.origin !== "http://" + host ||
      req.headers["content-type"] !== "application/json"
    )
      return res.writeHead(403).end()
    if (req.url === "/live") {
      res.setHeader("Content-Type", "application/x-ndjson;charset=utf-8")
      const started = Date.now()
      const emit = (value) => res.write(JSON.stringify(value) + "\n")
      try {
        let body = ""
        req.setEncoding("utf8")
        for await (const part of req) {
          body += part
          if (body.length > 18000000)
            throw new StudioError("첨부 자료 전체 용량 초과")
        }
        const result = await live.run(JSON.parse(body), (message) =>
          emit({ message }),
        )
        emit({ result })
      } catch (error) {
        const {llm, images, layers} = live.status()
        const usage = error.usage || (error instanceof StudioError ? {
          llmCalls: 0, imageCalls: 0, layerCalls: 0,
          remaining: {llm, images, layers}, elapsedMs: Date.now() - started,
        } : undefined)
        emit({
          usage,
          ...(error.checkMode === "relaxed"
            ? { checkMode: error.checkMode, warnings: error.warnings, aesthetic: error.aesthetic }
            : {}),
          error:
            error instanceof StudioError
              ? (/한도|승인된/.test(error.message) && !error.message.includes("HTTP") ? "CLICK 호출 제한 · " : "") + error.message
              : "요청 처리 실패 · 자료 형식과 서버 상태를 확인하세요.",
        })
      }
      return res.end()
    }
    res.setHeader("Content-Type", "application/json")
    if (req.url === "/studio-plan" && live.status().mode !== "rules")
      return res
        .writeHead(409)
        .end(
          JSON.stringify({
            error: "서버 모드가 변경되었습니다. 새로 고침하세요.",
          }),
        )
    try {
      let data = ""
      req.setEncoding("utf8")
      for await (const chunk of req) {
        data += chunk
        if (data.length > 450000) throw Error()
      }
      const { asOf, ...input } = JSON.parse(data)
      const draft = create(input, new Date(asOf ?? Date.now()).toISOString())
      res.end(
        JSON.stringify(
          req.url === "/studio-plan" ? studioResult(draft) : draft,
        ),
      )
    } catch {
      res.writeHead(400).end(
        JSON.stringify({
          error:
            "입력이나 수정 대상을 확인해 주세요. 가격과 날짜는 한 개일 때 변경할 수 있어요.",
        }),
      )
    }
  }).listen(port, "127.0.0.1", () => console.log("CLICK Studio http://" + host + "/studio"))
}
if (process.env.NODE_ENV !== "test") {
  const settings = loadSettings()
  if (!["rules", "live"].includes(settings.mode))
    throw Error("CLICK_AI_MODE must be rules or live")
  startStudio(
    createLive(settings, {
      log: (usage) => console.info(JSON.stringify(usage)),
    }),
  )
}
