import test from "node:test"
import assert from "node:assert/strict"
import {
  artDirectionSchema,
  artDirectionSchemaFor,
  createImageCampaign,
  directorRequest,
  parseArtDirectionText,
  phase5Briefs,
  planPhase5,
  validateArtDirections,
  validateCampaignBriefs,
} from "./director.mjs"
import { imageBrief } from "./brief.mjs"
import { phase6Briefs } from "./phase6Briefs.mjs"

const config = {
  provider: "fal-openrouter",
  model: "google/gemini-helium",
  fal: "mock",
  llmLimit: 1,
}

function samplePlan() {
  return {
    directions: phase5Briefs.map((brief) => ({
      id: brief.id,
      audienceHypothesis: "A visual audience hypothesis.",
      concept: "A distinct campaign concept.",
      photography: "A product-specific photo treatment.",
      typography: "A legible display type treatment.",
      composition: "An asymmetric composition.",
      paletteAndTexture: "A deliberate palette and texture.",
      graphicTreatment: "One purposeful graphic idea.",
      visualHierarchy: "Product, title, and price hierarchy.",
      imagePrompt: `Create a full poster for ${brief.product}, price ${brief.price}.`,
    })),
  }
}

function response(content) {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content } }],
      usage: {
        prompt_tokens: 10,
        completion_tokens: 20,
        total_tokens: 30,
        cost: 0.0001,
      },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  )
}

test("strict Helium art direction uses one schema request for five campaigns", async () => {
  const expected = samplePlan()
  const requests = []
  const usage = {}
  const result = await planPhase5(config, {
    usage,
    send: async (url, options) => {
      requests.push({ url, body: JSON.parse(options.body) })
      return response(JSON.stringify(expected))
    },
  })

  assert.equal(requests.length, 1)
  assert.equal(
    requests[0].url,
    "https://fal.run/openrouter/router/openai/v1/chat/completions",
  )
  assert.deepEqual(
    requests[0].body.response_format.json_schema.schema,
    artDirectionSchema,
  )
  assert.equal(usage.llmCalls, 1)
  assert.equal(result.plan.directions.length, 5)
})

test("text fallback is one request with a local JSON parser", async () => {
  const expected = samplePlan()
  const requests = []
  const result = await planPhase5(config, {
    strategy: "text",
    send: async (url, options) => {
      const body = JSON.parse(options.body)
      requests.push({ url, body })
      return response("```json\n" + JSON.stringify(expected) + "\n```")
    },
  })

  assert.equal(requests.length, 1)
  assert.equal(requests[0].body.max_tokens, 4096)
  assert.equal(requests[0].body.response_format, undefined)
  assert.equal(result.strategy, "text")
  assert.equal(result.plan.directions.length, 5)
})

test("art direction sends a small context-specific subset, not the full catalog", () => {
  const request = directorRequest([
    {
      id: "bakery",
      businessType: "bakery",
      product: "크루아상",
      price: "4,800원",
      purpose: "신메뉴 출시",
      directionGoal: "Create a readable bakery menu poster.",
      confirmedDetails: [],
      synthetic: true,
      displayCopy: ["크루아상", "4,800원"],
    },
  ])
  const input = JSON.parse(request.input)
  const selected = input.campaigns[0].selectedDesignPrinciples

  assert.ok(selected.length <= 3)
  assert.ok(selected.some(({ id }) => id === "food-texture-through-light"))
  assert.ok(
    selected.every(({ evidenceReferenceIds }) => evidenceReferenceIds.length > 0),
  )
  assert.equal("source_url" in input.campaigns[0], false)
  assert.equal("preview_url" in input.campaigns[0], false)
})

test("Phase 6 synthetic briefs validate and create one dynamic planning request", async () => {
  const expected = {
    directions: phase6Briefs.map((brief) => ({
      id: brief.id,
      audienceHypothesis: "A visual audience hypothesis.",
      concept: `A distinct campaign for ${brief.product}.`,
      photography: `A product photograph for ${brief.product}.`,
      typography: "A legible display type treatment.",
      composition: "A product-led composition.",
      paletteAndTexture: "A deliberate palette and texture.",
      graphicTreatment: "One purposeful graphic idea.",
      visualHierarchy: "Product, title, and price hierarchy.",
      imagePrompt: `Create a full poster for ${brief.product}, price ${brief.price}.`,
    })),
  }
  const requests = []
  const usage = {}
  const result = await planPhase5(config, {
    briefs: phase6Briefs,
    usage,
    send: async (url, options) => {
      requests.push(JSON.parse(options.body))
      return response(JSON.stringify(expected))
    },
  })

  assert.deepEqual(validateCampaignBriefs(phase6Briefs), [])
  assert.deepEqual(
    requests[0].response_format.json_schema.schema,
    artDirectionSchemaFor(phase6Briefs),
  )
  assert.equal(artDirectionSchema.properties.directions.items.properties.id.enum.length, 5)
  assert.equal(requests.length, 1)
  assert.equal(result.plan.directions.length, 5)
  assert.equal(usage.llmCalls, 1)
  assert.equal(usage.imageCalls, 0)
  const brief = phase6Briefs[0]
  const direction = result.plan.directions[0]
  const prompt = imageBrief(
    "B",
    "editorial",
    {},
    createImageCampaign(brief, direction, phase6Briefs),
  )
  assert.match(prompt, /딸기라떼/)
  assert.match(prompt, /6,500원/)
  assert.match(prompt, /synthetic concept test/)
})

test("local parser rejects malformed text and plan validation rejects duplicates", () => {
  assert.throws(() => parseArtDirectionText("not json"))
  const plan = samplePlan()
  plan.directions[4].id = plan.directions[0].id
  assert.ok(validateArtDirections(plan).some((error) => /중복/.test(error)))
})

test("fact validation blocks unconfirmed product details before image generation", () => {
  const plan = samplePlan()
  plan.directions[0].photography =
    "Show visible cream and milk layers with condensation."

  assert.ok(
    validateArtDirections(plan).some((error) =>
      /확인되지 않은 상품 표현/.test(error),
    ),
  )
})

test("fact validation accepts a seasonal direction when the brief explicitly says season", () => {
  const plan = {
    directions: phase6Briefs.map((brief) => ({
      id: brief.id,
      audienceHypothesis: "A visual audience hypothesis.",
      concept: `A distinct campaign for ${brief.product}.`,
      photography: "A product-specific photo treatment.",
      typography: "A legible display type treatment.",
      composition: "An asymmetric composition.",
      paletteAndTexture: "A deliberate palette and texture.",
      graphicTreatment: "One purposeful graphic idea.",
      visualHierarchy: "Product, title, and price hierarchy.",
      imagePrompt: `Create a full poster for ${brief.product}, price ${brief.price}${brief.id === "bakery-strawberry-cake" ? "; seasonal bakery art direction" : ""}.`,
    })),
  }

  assert.deepEqual(validateArtDirections(plan, phase6Briefs), [])
})

test("invalid plans are exposed to the persistence hook before validation stops", async () => {
  const plan = samplePlan()
  plan.directions[0].photography = "Show visible milk and cream."
  let captured

  await assert.rejects(
    planPhase5(config, {
      send: async () => response(JSON.stringify(plan)),
      onPlan: (candidate) => {
        captured = candidate
      },
    }),
    /확인되지 않은 상품 표현/,
  )

  assert.ok(captured.errors.length > 0)
  assert.deepEqual(captured.plan, plan)
})

test("campaign conversion preserves exact copy and confirmed visual facts", () => {
  const brief = phase5Briefs.find(({ id }) => id === "restaurant-burger")
  const direction = samplePlan().directions.find(
    ({ id }) => id === brief.id,
  )
  const campaign = createImageCampaign(brief, direction)

  assert.deepEqual(campaign.displayCopy, ["소고기 치즈버거", "9,800원"])
  assert.deepEqual(campaign.confirmedDetails, [
    "소고기 패티",
    "치즈",
    "양상추",
    "토마토",
    "참깨 번",
  ])
  assert.equal(campaign.direction, direction.imagePrompt)
  assert.equal(campaign.synthetic, true)
})

test("bakery campaigns keep the business type and synthetic facts in the prompt", () => {
  const brief = phase5Briefs.find(({ id }) => id === "bakery-croissant")
  const direction = samplePlan().directions.find(
    ({ id }) => id === brief.id,
  )
  const campaign = createImageCampaign(brief, direction)
  const prompt = imageBrief("B", "editorial", {}, campaign)

  assert.match(prompt, /Korean bakery advertising poster/)
  assert.match(prompt, /플레인 크루아상/)
  assert.match(prompt, /속재료 없음; 토핑 없음/)
  assert.match(prompt, /synthetic concept test/)
})
