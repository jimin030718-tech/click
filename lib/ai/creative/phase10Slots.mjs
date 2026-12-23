// Phase 10 유료 호출 승인 슬롯. 가격 객체, 상품명 객체, 영역 수정은 서로 다른 승인을 씁니다.
// 기본값은 0이고 최대 1회입니다. 잠금 파일을 지워 다시 호출하지 마세요.
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { StudioError, ensure } from "./transport.mjs"

const names = {
  price: "CLICK_P10_PRICE",
  name: "CLICK_P10_NAME",
  region: "CLICK_P10_REGION",
}
const directory = () => join(process.cwd(), ".tmp-phase10")
const folderOf = (kind, identity, root) =>
  join(root, kind + "-" + createHash("sha256").update(identity).digest("hex"))

export function slotStatus(kind, root = directory(), env = process.env) {
  const used = existsSync(join(root, kind + "0.lock"))
  return { name: names[kind], used, ready: env[names[kind]] === "1" && !used }
}
export const hasSaved = (kind, identity, root = directory()) =>
  existsSync(join(folderOf(kind, identity, root), "model.png"))

// 같은 요청의 모델 응답이 저장돼 있으면 추가 호출 없이 그 응답을 다시 검사합니다.
export function claim(
  kind,
  identity,
  { root = directory(), env = process.env, savedOnly = false } = {},
) {
  const folder = folderOf(kind, identity, root)
  const cached = hasSaved(kind, identity, root)
    ? readFileSync(join(folder, "model.png"))
    : null
  if (!cached) {
    ensure(!savedOnly, "저장된 수정 결과가 없습니다.")
    ensure(!existsSync(folder), "이미 접수한 요청입니다. 중복 호출을 차단했습니다.")
    ensure(
      slotStatus(kind, root, env).ready,
      "승인 횟수가 없거나 모두 사용했습니다. " + names[kind] + " 설정을 확인하세요.",
    )
    mkdirSync(root, { recursive: true })
    try {
      // 잠금 파일을 먼저 만들어 동시에 온 요청 중 하나만 통과시킵니다.
      writeFileSync(join(root, kind + "0.lock"), folder, { flag: "wx" })
    } catch {
      throw new StudioError("승인 횟수를 이미 사용했습니다. 중복 호출을 차단했습니다.")
    }
    mkdirSync(folder, { mode: 0o700 })
  }
  const save = (file, value) => {
    const path = join(folder, (cached ? "rechecked-" : "") + file)
    writeFileSync(
      path,
      Buffer.isBuffer(value) ? value : JSON.stringify(value, null, 2),
      { mode: 0o600 },
    )
    return path
  }
  return { cached, folder, save }
}
