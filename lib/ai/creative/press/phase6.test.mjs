import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import sharp from "sharp"
import { buildPhase6ManualPlan } from "./phase6ManualPlan.mjs"
import { runPhase6Batch } from "./phase6.mjs"
import { phase6Briefs } from "./phase6Briefs.mjs"

test("Phase 6 refuses unapproved or incomplete call budgets before network access", async () => {
  const root = join(tmpdir(), `click-phase6-budget-${process.pid}`)
  let requests = 0

  await assert.rejects(
    runPhase6Batch(
      {
        provider: "fal-openrouter",
        model: "google/gemini-helium",
        fal: "mock",
        llmLimit: 1,
        imageLimit: phase6Briefs.length - 1,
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
    /Nano Banana 3 이미지 5회/,
  )

  assert.equal(requests, 0)
  assert.equal(existsSync(root), false)
})

test("all Phase 6 campaign samples are explicitly synthetic and text-limited", () => {
  assert.equal(phase6Briefs.length, 5)
  assert.ok(phase6Briefs.every(({ synthetic }) => synthetic === true))
  assert.ok(
    phase6Briefs.every(
      ({ displayCopy, product, price }) =>
        displayCopy.length === 2 &&
        displayCopy.includes(product) &&
        displayCopy.includes(price),
    ),
  )
})

test("invalid Helium plans are saved and stop before any image request", async () => {
  const root = mkdtempSync(join(tmpdir(), "click-phase6-invalid-"))
  const candidate = buildPhase6ManualPlan()
  candidate.directions[0].photography += " Show visible milk."
  let requests = 0

  try {
    await assert.rejects(
      runPhase6Batch(
        {
          provider: "fal-openrouter",
          model: "google/gemini-helium",
          fal: "mock",
          llmLimit: 1,
          imageLimit: 5,
          layerLimit: 0,
        },
        {
          root,
          send: async () => {
            requests++
            return new Response(
              JSON.stringify({
                choices: [{ message: { content: JSON.stringify(candidate) } }],
                usage: {
                  prompt_tokens: 10,
                  completion_tokens: 20,
                  total_tokens: 30,
                  cost: 0.0001,
                },
              }),
              { status: 200, headers: { "content-type": "application/json" } },
            )
          },
        },
      ),
      /확인되지 않은 상품 표현/,
    )

    assert.equal(requests, 1)
    const folder = join(root, readdirSync(root)[0])
    const savedPlan = JSON.parse(readFileSync(join(folder, "plan.json"), "utf8"))
    const review = JSON.parse(readFileSync(join(folder, "review.json"), "utf8"))
    const usage = JSON.parse(readFileSync(join(folder, "usage.json"), "utf8"))
    assert.deepEqual(savedPlan, candidate)
    assert.equal(review.status, "failed")
    assert.equal(usage.llmCalls, 1)
    assert.equal(usage.imageCalls, 0)
    assert.equal(usage.actualFalUSD, 0.0001)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("approved manual art direction runs five images without another Helium request", async () => {
  const root = mkdtempSync(join(tmpdir(), "click-phase6-manual-"))
  const source = await sharp({
    create: {
      width: 3,
      height: 4,
      channels: 3,
      background: "#d33",
    },
  })
    .png()
    .toBuffer()
  const dataUrl = `data:image/png;base64,${source.toString("base64")}`
  const manualPlan = buildPhase6ManualPlan()
  let requests = 0

  try {
    const folder = await runPhase6Batch(
      {
        provider: "fal-openrouter",
        model: "google/gemini-helium",
        fal: "mock",
        llmLimit: 0,
        imageLimit: 5,
        layerLimit: 0,
      },
      {
        root,
        manualPlan,
        send: async (url) => {
          requests++
          assert.match(url, /^https:\/\/fal\.run\//)
          return new Response(
            JSON.stringify({ images: [{ url: dataUrl }], usage: { cost: 0.01 } }),
            { status: 200, headers: { "content-type": "application/json" } },
          )
        },
      },
    )

    const review = JSON.parse(readFileSync(join(folder, "review.json"), "utf8"))
    const usage = JSON.parse(readFileSync(join(folder, "usage.json"), "utf8"))
    assert.equal(requests, 5)
    assert.equal(review.manualCorrections, true)
    assert.equal(review.status, "passed")
    assert.equal(usage.llmCalls, 0)
    assert.equal(usage.imageCalls, 5)
    assert.equal(usage.actualFalUSD, 0.05)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
