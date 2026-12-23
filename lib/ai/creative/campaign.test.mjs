import { assess } from "./studioDirection.mjs"
import test from "node:test"
import assert from "node:assert/strict"
import { campaign, reviewDesign, fields, editRegion, uri } from "./campaign.mjs"
import { allowed } from "./previewServer.mjs"
import sharp from "sharp"
const design = Object.fromEntries(
  fields.map((k) => [
    k,
    "Use cream background and seasonal palette with signature lettering.",
  ]),
)
test("visual context stays independent of ungrounded ingredients", () => {
  assert.deepEqual(reviewDesign(design).issues, [])
  const filtered = reviewDesign({
    ...design,
    lighting: "Use milk foam and cream filling",
    price: "99원",
  })
  assert.ok(filtered.accepted)
  assert.equal(filtered.design.lighting, undefined)
  assert.equal(filtered.issues[0].field, "lighting")
  assert.equal(
    reviewDesign({ ...design, composition: "Add syrup and berries" }).accepted,
    false,
  )
})
const pitch = {
  concepts: [1, 2, 3].map((i) => ({
    idea: "idea " + i,
    spatialMove: "contour",
    weakness: "contrast",
    scores: {
      originality: 8,
      productFit: 8,
      purpose: 8,
      craft: 8,
      lettering: 8,
      storeUse: 8,
    },
  })),
  winner: 1,
  design,
  copyCheck: "emotion-only",
  moodLine: "오늘의 붉은 쉼표",
}
test("concepts, mood copy and measurable claims stay separate", () => {
  const evaluate = (patch) =>
    assess({ ...pitch, ...patch }, "오늘의 메뉴", "파스타")
  assert.equal(evaluate({}).line, pitch.moodLine)
  assert.equal(evaluate({ concepts: [] }).valid, false)
  for (const moodLine of [
    "국산 한우",
    "무료 증정",
    "천연 버터",
    "오늘만 반값",
    "수제 우유",
  ])
    assert.equal(evaluate({ moodLine }).line, "")
  assert.equal(evaluate({ copyCheck: "claim-or-uncertain" }).line, "")
  assert.equal(
    reviewDesign({ ...design, composition: "75% height" }).accepted,
    true,
  )
  assert.equal(
    reviewDesign({ ...design, composition: "75% off" }).accepted,
    false,
  )
  assert.equal(
    reviewDesign({ ...design, palette: "muted cream (#D9CBB8)." }).issues
      .length,
    0,
  )
})
test("fal-only planning, product then logo, independent copy", async () => {
  const photo = await sharp({
    create: { width: 300, height: 400, channels: 3, background: "red" },
  })
    .png()
    .toBuffer()
  const logo = await sharp(photo).resize(30).png().toBuffer()
  const calls = [],
    saved = {}
  const result = await campaign({
    config: { fal: "test" },
    memo: "매장 파스타",
    copy: "파스타\n15,000원",
    usage: { llmCalls: 0, imageCalls: 0 },
    stage: () => {},
    photo: uri(photo),
    logo: uri(logo),
    save: (k, v) => (saved[k] = v),
    send: async (url, options) => {
      calls.push(url)
      const body = JSON.parse(options.body)
      if (calls.length === 1) {
        assert.equal(body.model, "google/gemini-helium")
        return Response.json({
          choices: [{ message: { content: JSON.stringify(pitch) } }],
        })
      }
      assert.deepEqual(body.image_urls, [uri(photo), uri(logo)])
      assert.match(body.prompt, /15,000원/)
      return Response.json({ images: [{ url: uri(photo) }] })
    },
  })
  assert.deepEqual(result, photo)
  assert.equal(calls.length, 2)
  assert.ok(calls.every((url) => url.startsWith("https://fal.run/")))
  assert.ok(calls[1].endsWith("/edit"))
  assert.ok(saved["helium.json"].text)
})
test("rejected plan preserved, no call for poster", async () => {
  let count = 0
  const saved = {}
  await assert.rejects(
    campaign({
      config: { fal: "test" },
      memo: "파스타",
      copy: "파스타",
      usage: { llmCalls: 0 },
      stage: () => {},
      save: (k, v) => (saved[k] = v),
      send: async () => {
        count++
        return Response.json({ choices: [{ message: { content: "{}" } }] })
      },
    }),
  )
  assert.equal(count, 1)
  assert.equal(saved["review.json"].final, null)
  assert.equal(saved["helium.json"].text, "{}")
})
test("no public or cross origin development endpoint", () => {
  assert.equal(
    allowed(
      new Request("https://example.com", { headers: { host: "example.com" } }),
    ),
    false,
  )
  assert.equal(
    allowed(
      new Request("http://localhost:3000", {
        method: "POST",
        headers: { host: "localhost:3000", origin: "https://other.test" },
      }),
    ),
    false,
  )
})
test("unchanged edit rejected", async () => {
  const base = await sharp({
    create: { width: 30, height: 40, channels: 3, background: "red" },
  })
    .png()
    .toBuffer()
  await assert.rejects(
    editRegion({
      base,
      rect: { x: 1, y: 2, width: 10, height: 10 },
      instruction: "price",
      generate: () => base,
      stage: () => {},
    }),
    /변화/,
  )
})
test("typographic organic and hex cream do not license product claims", () => {
  const good = reviewDesign({
    ...design,
    lettering: "organic brush-like edges",
    palette: "warm cream (#F5EFE0) surfaces",
  })
  assert.deepEqual(good.issues, [])
  assert.equal(
    reviewDesign({ ...design, lettering: "organic milk" }).accepted,
    false,
  )
})
