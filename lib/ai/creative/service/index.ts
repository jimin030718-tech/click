// 실제 로그인, DB, 저장소, fal 을 연결한 AI 포스터 서비스. ⚠️ 서버 코드에서만 import 하세요.
import { auth } from "@/lib/auth"
import { sql, transaction } from "@/lib/db"
import { createGenerator } from "./generate"
import { createLedger } from "./ledger"
import { createCreativeService } from "./service"
import { createMemory, createStorage } from "./storage"

export { toFileResponse, toResponse } from "./service"

const memory = createMemory()

export const creativeService = createCreativeService({
  env: process.env,
  userId: async () => (await auth())?.user?.id,
  ledger: (environment) => createLedger({ sql, transaction }, environment),
  storage: () => createStorage(process.env, undefined, memory),
  generator: (storage) => createGenerator({ falKey: process.env.FAL_KEY ?? "", storage }),
})
