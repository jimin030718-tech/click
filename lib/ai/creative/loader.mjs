import { registerHooks } from "node:module"
import { existsSync } from "node:fs"
registerHooks({
  resolve(s, c, next) {
    if (
      c.parentURL?.startsWith("file:") &&
      (s.startsWith(".") || s.startsWith("@/"))
    ) {
      const u = new URL(
        s.startsWith("@/") ? s.slice(2) : s,
        s.startsWith("@/")
          ? new URL("../../../", import.meta.url)
          : c.parentURL,
      )
      for (const ext of [".ts", "/index.ts"]) {
        const path = new URL(u.href.replace(/\.js$/, "") + ext)
        if (existsSync(path)) return next(path.href, c)
      }
    }
    return next(s, c)
  },
})
