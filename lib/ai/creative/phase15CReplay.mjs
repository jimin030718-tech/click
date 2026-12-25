import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { legacy15, lock15, review15 } from "./phase15.mjs"
import { trials, request15C, reviewDocument } from "./phase15C.mjs"

const root = ".tmp-phase15/15C"
mkdirSync(root, { recursive: true })
const out = mkdtempSync(join(root, "offline-"))
const save = (name, value) =>
  writeFileSync(join(out, name + ".json"), JSON.stringify(value, null, 2))
for (const [id, memo] of Object.entries(trials)) save(id, request15C(memo))
// 과거 응답에는 새 문서가 없다. 회귀 검사용으로 원문 일부를 그대로 연결한다.
const report = []
for (const key of [
  "latte/B",
  "latte/C",
  "tteokbokki/B",
  "tteokbokki/C",
  "latte",
]) {
  const old = key.includes("/")
  const path = old ? ".tmp-phase14/" + key : ".tmp-phase15/latte"
  const source = JSON.parse(
    JSON.parse(readFileSync(join(path, "helium.json"), "utf8")).text,
  )
  const data = old ? legacy15(source) : source
  const id = key.split("/")[0]
  const fragments = [data.idea, data.lettering, data.graphics, data.price]
  const name = key.replace("/", "-")
  const record = (k, v) => save(name + "-" + k, v)
  const lock = lock15(trials[id])
  const { after, edits } = review15(lock, data)
  record("facts", { after, edits })
  record("source", source)
  const snapshot = {}
  try {
    reviewDocument(
      lock,
      ["Use product photography and graphic design.", ...fragments].join(" "),
      (k, v) => {
        snapshot[k] = v
        record(k, v)
      },
    )
    report.push({ key, result: "통과" })
  } catch (e) {
    if (!snapshot.review?.issues.length) throw e
    report.push({
      key,
      result: e.message,
      issues: snapshot.review.issues,
      edits: snapshot.review.edits,
    })
  }
}
save("report", { report, planningCalls: 0, imageCalls: 0, costUSD: 0 })
console.log(out, report)
