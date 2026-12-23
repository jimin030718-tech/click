import { createHash } from "node:crypto"
import hashes from "./hashes.json" with { type: "json" }
import { mkdirSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { openFonts } from "./fonts.mjs"
const directory = fileURLToPath(
  new URL("./node_modules/press-fonts/", import.meta.url),
)
mkdirSync(directory, { recursive: true })
for (const name of Object.values(openFonts)) {
  const family = name.split("-")[0].toLowerCase()
  for (const file of [name + ".ttf", "OFL.txt"]) {
    const url =
      "https://raw.githubusercontent.com/google/fonts/main/ofl/" +
      family +
      "/" +
      file
    const res = await fetch(url)
    if (!res.ok) {
      console.error(name, file, res.status)
      process.exitCode = 1
      continue
    }
    const data = Buffer.from(await res.arrayBuffer())
    if (file === "OFL.txt" && !/SIL OPEN FONT LICENSE/i.test(data.toString()))
      throw Error(name)
    const target = file === "OFL.txt" ? family + "-OFL.txt" : file
    if (createHash("sha256").update(data).digest("hex") !== hashes[target])
      throw Error("Recheck font and license " + target)
    writeFileSync(directory + target, data)
    console.log(name, file, data.length)
  }
}
