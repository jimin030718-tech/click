// Server-only generation orchestration. A route can supply real services after the DB and model contracts are agreed.
import { createHash } from "node:crypto"
import { buildImagePrompt, type BuildImagePromptInput } from "./buildImagePrompt"
import { finishImageAnalysis, selectImageAnalysis, startImageAnalysis } from "./imageAnalysisMood"
import { getFinalImageComposition } from "../../templates/final/imageCompositionPrompt"
import { getFinalPosterTemplate } from "../../templates/final/catalog"
import type { ImageIntegration } from "../../templates/final/parsePosterTemplate"

type Purpose = BuildImagePromptInput["purpose"]
type Target = { type: "slot"; index: number } | { type: "background" }
type ImageRole = "product" | "poster-reference"

export type ImageGenerationRequest = Pick<BuildImagePromptInput,
  "templateId" | "imageSlotIndex" | "imageDescription" | "subjectDetails" |
  "extraKeyword" | "paletteIndex" | "subjectKind"> & {
  purpose: Purpose
  moodId?: string
  productAssetId?: string
  posterReferenceAssetId?: string
  analysisResultId?: string
}

type OwnedImage = { id: string; userId: string; role: ImageRole; versionId: string; url: string }
type StoredResult = { assetId: string; url: string }
type ErrorCode = "INVALID_REQUEST" | "UNAUTHORIZED" | "IMAGE_NOT_AVAILABLE" | "ANALYSIS_REQUIRED" |
  "UNAVAILABLE" | "LIMIT_REACHED" | "IDEMPOTENCY_CONFLICT" | "GENERATION_FAILED" | "RESULT_STORAGE_FAILED"

export type ImageGenerationResponse =
  | { status: "succeeded"; requestId: string; target: Target; assetId: string; url: string; remaining: number }
  | { status: "pending"; requestId: string; target: Target; remaining?: number }
  | { status: "failed"; requestId?: string; target?: Target; errorCode: ErrorCode; remaining?: number }

type ReservationOutcome =
  | { status: "reserved"; reservationId: string; remaining: number }
  | { status: "existing"; response: ImageGenerationResponse }
  | { status: "limit"; remaining: number }
  | { status: "conflict" }

export interface ImageGenerationUsage {
  /** Atomically check quota, reserve usage, and claim the idempotency key in one DB transaction. */
  reserve(input: {
    userId: string; feature: "generate"; requestId: string; payloadHash: string; target: Target
  }): Promise<ReservationOutcome>
  /** Persist settlement and the replayable response atomically. Unknown charges remain reserved. */
  settle(input: {
    reservationId: string
    charge: "billable" | "not-billable" | "unknown"
    providerRequestId?: string
    response: ImageGenerationResponse
  }): Promise<ImageGenerationResponse>
}

type ProviderResult =
  | { status: "complete"; providerRequestId: string; imageUrl: string }
  | { status: "failed"; charge: "billable" | "not-billable"; providerRequestId?: string }
  | { status: "unknown"; providerRequestId?: string }

export interface ImageGenerationAdapter {
  generate(input: {
    requestId: string; purpose: Purpose; prompt: string; target: Target
    productImage?: OwnedImage; posterReference?: OwnedImage
    composition?: ReturnType<typeof getFinalImageComposition>
  }): Promise<ProviderResult>
}

export interface ImageGenerationServices {
  /** A trusted server lookup, scoped to the authenticated user and requested role. */
  resolveOwnedImage(input: { userId: string; assetId: string; role: ImageRole }): Promise<OwnedImage | null>
  resolveAnalysis(input: { userId: string; analysisResultId: string }): Promise<{
    userId: string; productVersionId: string; recommendation: unknown
  } | null>
  usage: ImageGenerationUsage
  adapter: ImageGenerationAdapter
  /** Enable extensions only when the selected renderer can composite them. */
  resolveIntegration?(templateId: string, slotIndex: number): ImageIntegration | undefined
  /** Validate provider output with the selected provider's download policy before saving it. */
  storeResult(input: { userId: string; requestId: string; imageUrl: string; target: Target }): Promise<StoredResult>
}

const requestFields = new Set([
  "purpose", "templateId", "imageSlotIndex", "productAssetId", "posterReferenceAssetId",
  "imageDescription", "subjectDetails", "extraKeyword", "moodId", "paletteIndex", "analysisResultId", "subjectKind",
])
const detailFields = new Set(["formAndQuantity", "ingredients", "texture", "requirements", "props", "cameraAngle", "placement"])
const isIdentifier = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value)

function parseRequest(value: unknown): ImageGenerationRequest | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some((key) => !requestFields.has(key))) return
  const input = value as ImageGenerationRequest
  const { purpose, productAssetId, posterReferenceAssetId, analysisResultId, imageSlotIndex, moodId, subjectDetails } = input
  if (purpose !== "reference-product" && purpose !== "reference-food" &&
      purpose !== "from-description" && purpose !== "background") return
  const isReference = purpose === "reference-product" || purpose === "reference-food"
  if (!isIdentifier(input.templateId) || [productAssetId, posterReferenceAssetId, analysisResultId, moodId]
      .some((id) => id !== undefined && !isIdentifier(id))) return
  if (imageSlotIndex !== undefined && (!Number.isSafeInteger(imageSlotIndex) || imageSlotIndex < 0)) return
  if (productAssetId && productAssetId === posterReferenceAssetId) return
  if ((moodId === "image-analysis") !== Boolean(analysisResultId) ||
      (moodId === "image-analysis" && (!productAssetId || input.paletteIndex !== undefined))) return
  if ((isReference || moodId === "image-analysis") !== Boolean(productAssetId)) return
  if (purpose === "background" && (imageSlotIndex !== undefined || subjectDetails !== undefined || input.subjectKind !== undefined)) return
  if (purpose === "from-description" && (typeof input.imageDescription !== "string" || !input.imageDescription.trim())) return
  if (subjectDetails !== undefined && (!subjectDetails || typeof subjectDetails !== "object" ||
      Array.isArray(subjectDetails) || Object.keys(subjectDetails).some((key) => !detailFields.has(key)))) return
  return input
}

function ownsImage(image: OwnedImage | null, userId: string, assetId: string, role: ImageRole): image is OwnedImage {
  return Boolean(image && image.userId === userId && image.id === assetId && image.role === role &&
    image.versionId && image.url)
}

function hashRequest(request: ImageGenerationRequest, resolvedVersions: readonly (string | undefined)[], prompt: string) {
  // Stable for equivalent JSON object key order, including optional detail fields.
  const sorted = Object.fromEntries(Object.entries(request).sort(([a], [b]) => a.localeCompare(b)))
  if (request.subjectDetails) {
    sorted.subjectDetails = Object.fromEntries(Object.entries(request.subjectDetails).sort(([a], [b]) => a.localeCompare(b)))
  }
  return createHash("sha256").update(JSON.stringify([sorted, resolvedVersions, prompt])).digest("hex")
}

/** The caller supplies userId from the authenticated session, never from the request body. */
export async function generateImage(
  context: { userId?: string; requestId: string },
  body: unknown,
  services?: ImageGenerationServices,
): Promise<ImageGenerationResponse> {
  const { userId, requestId } = context
  if (!userId) return { status: "failed", errorCode: "UNAUTHORIZED" }
  const input = parseRequest(body)
  if (!input || !isIdentifier(requestId)) return { status: "failed", errorCode: "INVALID_REQUEST" }
  const target: Target = input.purpose === "background"
    ? { type: "background" }
    : { type: "slot", index: input.imageSlotIndex ?? 0 }
  const fail = (errorCode: ErrorCode, remaining?: number): ImageGenerationResponse =>
    ({ status: "failed", requestId, target, errorCode, ...(remaining === undefined ? {} : { remaining }) })
  if (!services?.usage?.reserve || !services.usage.settle || !services.resolveOwnedImage ||
      !services.resolveAnalysis || !services.adapter?.generate || !services.storeResult) return fail("UNAVAILABLE")

  let productImage: OwnedImage | undefined
  let posterReference: OwnedImage | undefined
  let analysis: Awaited<ReturnType<ImageGenerationServices["resolveAnalysis"]>> = null
  const moodId = input.moodId ?? "auto"
  try {
    if (input.productAssetId) {
      const image = await services.resolveOwnedImage({ userId, assetId: input.productAssetId, role: "product" })
      if (!ownsImage(image, userId, input.productAssetId, "product")) return fail("IMAGE_NOT_AVAILABLE")
      productImage = image
    }
    if (input.posterReferenceAssetId) {
      const image = await services.resolveOwnedImage({ userId, assetId: input.posterReferenceAssetId, role: "poster-reference" })
      if (!ownsImage(image, userId, input.posterReferenceAssetId, "poster-reference")) return fail("IMAGE_NOT_AVAILABLE")
      posterReference = image
    }
    if (input.analysisResultId) {
      analysis = await services.resolveAnalysis({ userId, analysisResultId: input.analysisResultId })
    }
  } catch {
    return fail("UNAVAILABLE")
  }

  let moodSelection: BuildImagePromptInput["moodSelection"]
  if (moodId === "image-analysis") {
    if (!analysis || !productImage || analysis.userId !== userId || analysis.productVersionId !== productImage.versionId) {
      return fail("ANALYSIS_REQUIRED")
    }
    const request = { productPhotoId: productImage.versionId, requestId }
    const pending = startImageAnalysis(selectImageAnalysis(), request.productPhotoId, request.requestId)
    moodSelection = finishImageAnalysis(pending, request, { ok: true, recommendation: analysis.recommendation })
    if (moodSelection.mode !== "image-analysis" || moodSelection.analysis.status !== "ready") return fail("ANALYSIS_REQUIRED")
  }

  let prompt: string
  let composition: ReturnType<typeof getFinalImageComposition>
  try {
    const imageIntegration = target.type === "slot" ? services.resolveIntegration?.(input.templateId, target.index) : undefined
    composition = target.type === "slot" ? getFinalImageComposition(input.templateId, target.index, imageIntegration) : undefined
    const promptInput = {
      templateId: input.templateId, imageSlotIndex: input.imageSlotIndex, moodId, paletteIndex: input.paletteIndex,
      imageDescription: input.imageDescription, subjectDetails: input.subjectDetails,
      extraKeyword: input.extraKeyword, subjectKind: input.subjectKind,
      hasPosterReferenceImage: Boolean(posterReference), moodSelection, productPhotoId: productImage?.versionId,
      imageIntegration,
      // 새 템플릿은 화면이 디자인팀 팔레트로 그리므로, 사진도 같은 팔레트를 씁니다. (요청 값이 아니라 서버가 정함)
      paletteSource: getFinalPosterTemplate(input.templateId) ? "design-candidate" as const : undefined,
    }
    prompt = input.purpose === "reference-product" || input.purpose === "reference-food"
      ? buildImagePrompt({ ...promptInput, purpose: input.purpose, hasReferenceImage: true })
      : buildImagePrompt({ ...promptInput, purpose: input.purpose })
  } catch {
    return fail("INVALID_REQUEST")
  }

  let reservation: ReservationOutcome
  try {
    reservation = await services.usage.reserve({
      userId, feature: "generate", requestId, target,
      payloadHash: hashRequest(input, [productImage?.versionId, posterReference?.versionId,
        composition && JSON.stringify([composition.integrationMode, composition.integrationVariant, composition.bleedBounds])], prompt),
    })
  } catch {
    return fail("UNAVAILABLE")
  }
  if (reservation.status === "existing") return reservation.response
  if (reservation.status === "limit") return fail("LIMIT_REACHED", reservation.remaining)
  if (reservation.status === "conflict") return fail("IDEMPOTENCY_CONFLICT")
  if (reservation.status !== "reserved" || !reservation.reservationId) return fail("UNAVAILABLE")

  const pending: ImageGenerationResponse = { status: "pending", requestId, target }
  let outcome: ProviderResult
  try {
    outcome = await services.adapter.generate({
      requestId, purpose: input.purpose, target, prompt,
      productImage: input.purpose === "reference-product" || input.purpose === "reference-food" ? productImage : undefined,
      posterReference,
      ...(composition ? { composition } : {}),
    })
  } catch {
    outcome = { status: "unknown" }
  }

  let response: ImageGenerationResponse = pending
  const charge = outcome.status === "complete" ? "billable" : outcome.status === "failed" ? outcome.charge : "unknown"
  if (outcome.status === "complete") {
    try {
      const result = await services.storeResult({ userId, requestId, imageUrl: outcome.imageUrl, target })
      response = { status: "succeeded", requestId, target, ...result, remaining: reservation.remaining }
    } catch {
      response = fail("RESULT_STORAGE_FAILED", reservation.remaining)
    }
  } else if (outcome.status === "failed") {
    response = fail("GENERATION_FAILED", reservation.remaining)
  }

  try {
    return await services.usage.settle({
      reservationId: reservation.reservationId, charge, providerRequestId: outcome.providerRequestId, response,
    })
  } catch {
    return pending
  }
}
