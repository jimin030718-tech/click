import { readFileSync } from "node:fs"

const read = (path) => readFileSync(new URL(path, import.meta.url))
const home = read("../../../.next/server/app/index.html").toString()
const styles = home.match(/<link rel="stylesheet"[^>]*>/g)
const header = home.match(/<header class="site-header">.*?<\/header>/s)?.[0]
const footer = home.match(/<footer>.*?<\/footer>/s)?.[0]
const main = home.match(/<main>.*?<\/main>/s)?.[0]
if (!header || !styles || !main || !footer) throw Error("Check home markup")

// Static build fragments only. Never load Next runtime, sessions or production APIs.
export function serveStudio(url, res) {
  function send(type, body) {
    res.setHeader("X-Content-Type-Options", "nosniff")
    res.writeHead(200, { "Content-Type": type })
    res.end(body)
  }
  if (/^\/_next\/static\/css\/[a-f0-9]+\.css$/.test(url))
    return send("text/css", read("../../../.next/" + url.slice(7)))
  if (/^\/assets\/[\w/-]+\.(png|jpe?g|webp)$/.test(url))
    return send(
      "image/" + url.split(".").pop().replace("jpg", "jpeg"),
      read("../../../public" + url),
    )
  if (url === "/response.mjs") return send("text/javascript;charset=utf-8", read("response.mjs"))
  if (url === "/studio.js")
    return send("text/javascript;charset=utf-8", read("studio.js"))
  if (url !== "/studio" && url !== "/before") return res.writeHead(404).end()
  const before = url === "/before"
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net; font-src 'self' https://fonts.gstatic.com https://cdn.jsdelivr.net https://hangeul.pstatic.net; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
  )
  res.setHeader("Referrer-Policy", "no-referrer")
  const nav = header
    .replace('href="/"', 'href="/studio"')
    .replace('href="/"', 'href="http://localhost:3000/"')
    .replace(/href="\/(saved|guide)"/g, 'href="http://localhost:3000/$1"')
    .replace('href="/new"', 'href="/studio"')
  return send(
    "text/html;charset=utf-8",
    '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>CLICK</title>' +
      styles.join("") +
      '<div class="app-shell">' +
      (before ? header : nav) +
      (before ? main : read("studio.html")) +
      footer +
      '</div><script type="module" src="/studio.js"></script></html>',
  )
}
