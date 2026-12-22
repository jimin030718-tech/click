import test from "node:test"
import assert from "node:assert/strict"
import { existsSync } from "node:fs"

const built = existsSync(
  new URL("../../../.next/server/app/index.html", import.meta.url),
)
const studio = built ? await import("./studio.mjs") : null

function get(path) {
  const response = {
    headers: {},
    setHeader(key, value) {
      this.headers[key] = value
    },
    writeHead(code) {
      this.code = code
      return this
    },
    end(body) {
      this.body = body?.toString()
    },
  }
  studio.serveStudio(path, response)
  return response
}

const options = {
  skip: built ? false : "npm run build required for comparison",
}
test(
  "home snapshot and composer share built header, logo and styles",
  options,
  () => {
    const home = get("/before").body
    const ui = get("/studio").body
    for (const text of [home, ui]) {
      assert.match(text, /class="site-header"/)
      assert.match(text, /click-logo.png/)
      assert.doesNotMatch(text, /__next_f/)
    }
    const styles = (html) =>
      [...html.matchAll(/href="(\/_next\/static\/css\/[^"]+)"/g)].map(
        (m) => m[1],
      )
    assert.deepEqual(styles(ui), styles(home))
    assert.ok(styles(ui).length)
    for (const href of styles(ui)) assert.equal(get(href).code, 200)
  },
)
test(
  "studio is independent from template selection and preview",
  options,
  () => {
    const ui = get("/studio")
    assert.match(ui.body, /id="compose"/)
    assert.match(ui.body, /id="download"/)
    assert.doesNotMatch(ui.body, /category-tabs|template-grid|preview\.html/)
    assert.match(ui.headers["Content-Security-Policy"], /connect-src 'self'/)
  },
)
test("studio only serves public resources", options, () => {
  for (const path of [
    "/.env.local",
    "/assets/../logo.png",
    "/app/page.tsx",
    "/api/ai",
    "/server.mjs",
  ])
    assert.equal(get(path).code, 404)
})
test("studio marks results as drafts above the canvas", options, () => {
  const html = get("/studio").body
  assert.match(html, /id="draftLabel"[^>]*>규칙 기반 초안/)
  assert.match(html, /포스터 초안을 확인해 주세요/)
  assert.doesNotMatch(html, /포스터가 준비됐어요/)
  assert.ok(html.indexOf('id="draftLabel"') < html.indexOf('id="art"'))
  assert.match(get("/studio.js").body, /fetch\("\/studio-plan"/)
})
