import test from "node:test"
import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { runPhase6Edits } from "./phase6Edits.mjs"

test("Phase 6 edits fail closed when the approved image-call count is not three", async () => {
  const root = join(tmpdir(), `click-phase6-edits-${process.pid}`)
  let requests = 0

  await assert.rejects(
    runPhase6Edits(
      {
        provider: "fal-openrouter",
        model: "google/gemini-helium",
        fal: "mock",
        llmLimit: 0,
        imageLimit: 2,
        layerLimit: 0,
      },
      {
        root,
        send: async () => {
          requests++
          throw Error("unexpected network call")
        },
      },
    ),
    /fal 이미지 3회/,
  )

  assert.equal(requests, 0)
  assert.equal(existsSync(root), false)
})

test("remaining Phase 6 edits can exclude an already attempted case", async () => {
  const root = join(tmpdir(), `click-phase6-edits-remaining-${process.pid}`)
  let requests = 0

  await assert.rejects(
    runPhase6Edits(
      {
        provider: "fal-openrouter",
        model: "google/gemini-helium",
        fal: "mock",
        llmLimit: 0,
        imageLimit: 1,
        layerLimit: 0,
      },
      {
        root,
        caseIds: ["brush-latte-title", "burger-price"],
        send: async () => {
          requests++
          throw Error("unexpected network call")
        },
      },
    ),
    /fal 이미지 2회/,
  )

  assert.equal(requests, 0)
  assert.equal(existsSync(root), false)
})
