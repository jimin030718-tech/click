import { publish } from "./compose.mjs"
import { study, hybrid, editorialProof } from "./studies.mjs"
import { studies } from "./brief.mjs"
import { readFileSync } from "node:fs"
import { join } from "node:path"
const [kind, folder, style] = process.argv.slice(2)
const source = join(folder, "art.png")
if (kind === "studies") {
  for (const name of Object.keys(studies)) {
    try {
      await publish(source, study(name), join(folder, "proofs", name))
      console.log(name, "OK")
    } catch (error) {
      console.error(name, error.message)
      process.exitCode = 1
    }
  }
} else if (kind === "C") {
  const { mode, plan } = JSON.parse(
    readFileSync(join(folder, "plan.json"), "utf8"),
  )
  if (mode !== "C") throw Error("C plan required")
  await publish(
    source,
    style === "proof" ? editorialProof(plan) : hybrid(plan),
    join(folder, style === "proof" ? "proof" : "auto"),
  )
} else throw Error("Choose studies or C")
