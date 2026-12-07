import { deepStrictEqual, match, strictEqual } from "node:assert/strict"
import { test } from "node:test"
import { generateImage, type ImageGenerationServices } from "./imageGeneration"

const context = { userId: "user-1", requestId: "request-1" }
const textRequest = { purpose: "from-description", templateId: "promotion-top", imageDescription: "딸기 타르트 두 조각" }
const reference = {
  purpose: "reference-product", templateId: "promotion-middle", imageSlotIndex: 1,
  productAssetId: "product-1", posterReferenceAssetId: "poster-1",
}
type AdapterInput = Parameters<ImageGenerationServices["adapter"]["generate"]>[0]
type Settlement = Parameters<ImageGenerationServices["usage"]["settle"]>[0]
type Reservation = Parameters<ImageGenerationServices["usage"]["reserve"]>[0]

function fixture() {
  const submissions: AdapterInput[] = []
  const reservations: Reservation[] = []
  const settlements: Settlement[] = []
  const services: ImageGenerationServices = {
    resolveOwnedImage: async ({ userId, assetId, role }) => ({
      userId, id: assetId, role, versionId: `${assetId}-v1`, url: `https://assets.example/${assetId}`,
    }),
    resolveAnalysis: async () => ({
      userId: context.userId, productVersionId: "product-1-v1", recommendation: { moodId: "dark", paletteIndex: 1 },
    }),
    usage: {
      reserve: async (input) => {
        reservations.push(input)
        return { status: "reserved", reservationId: "res-1", remaining: 9 }
      },
      settle: async (input) => {
        settlements.push(input)
        return input.response
      },
    },
    adapter: {
      generate: async (input) => {
        submissions.push(input)
        return { status: "complete", providerRequestId: "mock-1", imageUrl: "https://output.example/photo.png" }
      },
    },
    storeResult: async () => ({ assetId: "result-1", url: "https://assets.example/result-1" }),
  }
  return { services, submissions, reservations, settlements }
}

test("reference generation reserves usage, assembles a prompt and sends distinct assets to the mock", async () => {
  const { services, submissions, reservations, settlements } = fixture()
  const result = await generateImage(context, reference, services)
  deepStrictEqual(result, {
    status: "succeeded", requestId: "request-1", target: { type: "slot", index: 1 },
    assetId: "result-1", url: "https://assets.example/result-1", remaining: 9,
  })
  strictEqual(reservations[0].userId, context.userId)
  match(reservations[0].payloadHash, /^[a-f0-9]{64}$/)
  strictEqual(submissions[0].productImage?.role, "product")
  strictEqual(submissions[0].posterReference?.role, "poster-reference")
  match(submissions[0].prompt, /authoritative reference/)
  match(submissions[0].prompt, /lower slot/)
  match(submissions[0].prompt, /Natural, neutral styling/)
  strictEqual(settlements[0].charge, "billable")
})

test("description and background target distinct outputs and auto is the default", async () => {
  const { services, submissions } = fixture()
  await generateImage(context, textRequest, services)
  await generateImage(context, { purpose: "background", templateId: "promotion-top" }, services)
  deepStrictEqual(submissions.map(({ target }) => target), [{ type: "slot", index: 0 }, { type: "background" }])
  strictEqual(submissions[0].productImage, undefined)
  match(submissions[0].prompt, /딸기 타르트 두 조각/)
  match(submissions[1].prompt, /Create one standalone background/)
  match(submissions[1].prompt, /Natural, neutral styling/)
})

test("invalid purpose, asset roles, template, slot, mood and untrusted fields stop before reservation", async () => {
  const { services, reservations, submissions } = fixture()
  for (const body of [
    { ...textRequest, purpose: "other" }, { ...reference, productAssetId: undefined },
    { ...reference, posterReferenceAssetId: reference.productAssetId },
    { ...textRequest, imageDescription: " " }, { ...textRequest, productAssetId: "original" },
    { ...reference, purpose: "background" }, { ...textRequest, templateId: "missing" },
    { ...textRequest, imageSlotIndex: 1 }, { ...textRequest, moodId: "unsupported" },
    { ...textRequest, paletteIndex: 3 }, { ...textRequest, model: "custom" },
    { ...textRequest, imageDescription: "a".repeat(1001) }, { ...textRequest, subjectDetails: { permissions: "all" } },
  ]) {
    const result = await generateImage(context, body, services)
    strictEqual(result.status === "failed" && result.errorCode, "INVALID_REQUEST")
  }
  deepStrictEqual([reservations.length, submissions.length], [0, 0])
})

test("image analysis requires server-owned photo version and a valid recommendation", async () => {
  const { services, submissions } = fixture()
  const input = { ...reference, moodId: "image-analysis", analysisResultId: "analysis-1" }
  await generateImage(context, input, services)
  match(submissions[0].prompt, /#08090B and #777B80/)
  const mismatches = [
    { userId: "other-user", productVersionId: "product-1-v1", recommendation: { moodId: "dark", paletteIndex: 1 } },
    { userId: context.userId, productVersionId: "stale", recommendation: { moodId: "dark", paletteIndex: 1 } },
    { userId: context.userId, productVersionId: "product-1-v1", recommendation: { moodId: "auto", paletteIndex: 9 } },
  ]
  for (const result of mismatches) {
    services.resolveAnalysis = async () => result
    const response = await generateImage(context, input, services)
    strictEqual(response.status === "failed" && response.errorCode, "ANALYSIS_REQUIRED")
  }
  strictEqual(submissions.length, 1)
})

test("authorization, ownership and usage are required before any mock model submission", async () => {
  const { services, submissions } = fixture()
  const unavailable = await generateImage(context, textRequest)
  strictEqual(unavailable.status === "failed" && unavailable.errorCode, "UNAVAILABLE")
  const unauthorized = await generateImage({ requestId: "request-1" }, textRequest, services)
  strictEqual(unauthorized.status === "failed" && unauthorized.errorCode, "UNAUTHORIZED")
  services.resolveOwnedImage = async ({ assetId, role }) => ({
    userId: "other-user", id: assetId, role, versionId: "v1", url: "https://assets.example/original",
  })
  const foreign = await generateImage(context, reference, services)
  strictEqual(foreign.status === "failed" && foreign.errorCode, "IMAGE_NOT_AVAILABLE")
  services.usage.reserve = async () => { throw new Error("DB unavailable") }
  const offline = await generateImage(context, textRequest, services)
  strictEqual(offline.status === "failed" && offline.errorCode, "UNAVAILABLE")
  services.usage.reserve = async () => ({ status: "limit", remaining: 0 })
  const limited = await generateImage(context, textRequest, services)
  strictEqual(limited.status === "failed" && limited.errorCode, "LIMIT_REACHED")
  strictEqual(submissions.length, 0)
})

test("atomic admission replays duplicate responses and rejects conflicts without a provider call", async () => {
  const { services, submissions } = fixture()
  const original = await generateImage(context, textRequest, services)
  services.usage.reserve = async () => ({ status: "existing", response: original })
  deepStrictEqual(await generateImage(context, textRequest, services), original)
  services.usage.reserve = async () => ({ status: "conflict" })
  const conflict = await generateImage(context, textRequest, services)
  strictEqual(conflict.status === "failed" && conflict.errorCode, "IDEMPOTENCY_CONFLICT")
  strictEqual(submissions.length, 1)
})

test("storage failure remains billable, provider failures can release a reservation and ambiguity stays pending", async () => {
  const { services, settlements } = fixture()
  services.storeResult = async () => { throw new Error("storage unavailable") }
  const storage = await generateImage(context, textRequest, services)
  strictEqual(storage.status === "failed" && storage.errorCode, "RESULT_STORAGE_FAILED")
  strictEqual(settlements[0].charge, "billable")
  services.adapter.generate = async () => ({ status: "failed", charge: "not-billable" })
  const refused = await generateImage(context, textRequest, services)
  strictEqual(refused.status === "failed" && refused.errorCode, "GENERATION_FAILED")
  strictEqual(settlements[1].charge, "not-billable")
  services.adapter.generate = async () => { throw new Error("timeout after submission") }
  strictEqual((await generateImage(context, textRequest, services)).status, "pending")
  strictEqual(settlements[2].charge, "unknown")
  services.usage.settle = async () => { throw new Error("DB unavailable") }
  strictEqual((await generateImage(context, textRequest, services)).status, "pending")
})
