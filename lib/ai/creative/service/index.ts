// 실제 로그인, DB, 저장소, fal 을 연결한 AI 포스터 서비스. ⚠️ 서버 코드에서만 import 하세요.
import { auth } from "@/lib/auth"
import { sql, transaction } from "@/lib/db"
import { createGenerator } from "./generate"
import { openLocal } from "./local"
import { localEnabled } from "./settings"
import { createLedger } from "./ledger"
import { createCreativeService } from "./service"
import { createMemory, createStorage } from "./storage"

export { toFileResponse, toResponse } from "./service"

const memory = createMemory()
const local = process.env.NODE_ENV === "development" && localEnabled(process.env) ? openLocal(process.env) : null

export const creativeService = createCreativeService({
  env: process.env,
  userId: async () => (await auth())?.user?.id,
  ledger: (environment) => local?.ledger ?? createLedger({ sql, transaction }, environment),
  storage: () => local?.storage ?? createStorage(process.env, undefined, memory),
  generator: (storage) =>
    createGenerator({
      resume17: local?.resume17,
      audit: Boolean(local && process.env.CLICK_CREATIVE_LOCAL_AUDIT === "yes"),
      engine: process.env.CLICK_CREATIVE_ENGINE === "legacy" ? "legacy" : "15c",
      falKey: process.env.FAL_KEY ?? "",
      storage,
    }),
})
