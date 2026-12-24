// 실제 로그인과 DB를 연결한 AI 포스터 서비스. ⚠️ app/api/ 에서만 import 하세요.
import { auth } from "@/lib/auth"
import { sql, transaction } from "@/lib/db"
import { createLedger } from "./ledger"
import { createCreativeService } from "./service"

export { toResponse } from "./service"

export const creativeService = createCreativeService({
  env: process.env,
  userId: async () => (await auth())?.user?.id,
  ledger: (environment) => createLedger({ sql, transaction }, environment),
})
