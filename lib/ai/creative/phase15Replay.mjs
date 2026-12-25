import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { menus } from "./phase14Run.mjs"
import { lock15, review15, legacy15, system15, schema15 } from "./phase15.mjs"

const save = (dir, name, value) =>
  writeFileSync(join(dir, name + ".json"), JSON.stringify(value, null, 2))
for (const [id, memo] of Object.entries(menus)) {
  const lock = lock15(memo)
  const dir = join(".tmp-phase15", id)
  mkdirSync(dir, { recursive: true })
  save(dir, "request", {
    system: system15,
    input: JSON.stringify(lock),
    schema: schema15,
  })
  if (!["latte", "tteokbokki"].includes(id)) continue
  for (const mode of ["B", "C"]) {
    const source = JSON.parse(
      readFileSync(join(".tmp-phase14", id, mode, "helium.json"), "utf8"),
    )
    const target = join(dir, "replay", mode)
    mkdirSync(target, { recursive: true })
    const saveStep = (k, v) => save(target, k, v)
    saveStep("helium", source)
    const { after, edits } = review15(
      lock,
      legacy15(JSON.parse(source.text)),
      saveStep,
    )
    console.log(id, mode, edits.length, after.idea, after.price)
  }
}
