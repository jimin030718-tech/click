import "./loader.mjs"
import { readFileSync } from "node:fs"
import assert from "node:assert/strict"
const { create } = await import("./engine.ts")
const suite = JSON.parse(
  readFileSync(process.argv[2], "utf8").replace(/^\uFEFF/, ""),
)
assert.equal(suite.cases.length, 20)
for (const { id, input, expected } of suite.cases) {
  const r = {
    memo: input.memo,
    docs: (input.documentSnippets ?? []).map((text, i) => ({
      id: "doc" + i,
      text,
    })),
    photos: [],
    edits: [],
  }
  const result = create(r, suite.asOf)
  assert.equal(result.publishable, false)
  const copy = result.blocks.map((b) => b.text).join(" · ")
  let revised
  if (expected.revision) {
    try {
      revised = create(
        { ...r, edits: [expected.revision.memo] },
        suite.asOf,
      ).blocks.map((b) => b.text)
    } catch {
      revised = "unsupported"
    }
  }
  console.log(
    JSON.stringify({
      id,
      copy,
      question: result.question,
      questionMismatch: !!result.question !== !!expected.blockingQuestion,
      literalFlags: expected.mustNotPublish.filter((w) => copy.includes(w)),
      revised,
      expected,
      photoDescriptions: input.photoDescriptions,
    }),
  )
}
