import type { Brief } from "./provider"
import { compose, checkCopy, type ProductBrief } from "./content"
import {
  designContext,
  directionPrompt,
  materialize,
  type Direction,
} from "./artDirection"
import { review } from "./design"
import { won } from "./plan"
import type { profiles } from "./profiles"

// Only a previously validated analysis can enter this second, offline review step.
// Product facts must also agree with the independent server extraction.
export function prepareReview(
  analysis: Brief,
  trusted: ProductBrief,
  photos: { id: string, ratio: number, role: string }[],
  references: typeof profiles,
) {
  if (
    analysis.question.length ||
    analysis.conflicts.length ||
    analysis.exclude.length ||
    !analysis.goals.some((g) => g.value === "신메뉴 출시") ||
    analysis.products.length !== 1 ||
    analysis.products[0].value !== trusted.product.value ||
    analysis.prices.length !== (trusted.price ? 1 : 0) ||
    (trusted.price && won(analysis.prices[0].value) !== trusted.price.value) ||
    analysis.ingredients.length !== (trusted.ingredient ? 1 : 0) ||
    (trusted.ingredient &&
      trusted.ingredient.value !== analysis.ingredients[0].value)
  )
    throw Error("fact mismatch")
  const blocks = compose(trusted)
  const context = designContext(blocks, photos, references)
  return { system: directionPrompt, data: context, reviewOnly: true }
}

export function reviewProposal(
  trusted: ProductBrief,
  photos: { id: string, ratio: number, role: string }[],
  references: typeof profiles,
  proposal: { blocks: ReturnType<typeof compose>, direction: Direction },
) {
  if (
    !proposal ||
    !Array.isArray(proposal.blocks) ||
    !checkCopy(trusted, proposal.blocks)
  )
    throw Error("unapproved copy")
  const blocks = compose(trusted)
  const context = designContext(blocks, photos, references)
  const page = materialize(context, proposal.direction)
  const reference = references.find(
    (r) => r.id === proposal.direction.reference,
  )!
  const quality = review(
    { blocks, photos, goals: ["신메뉴 출시"], memo: "" },
    [page],
    reference.bg,
    reference.ink,
  )
  if (quality.errors.length) throw Error("layout quality")
  return {
    page,
    quality,
    referenceId: reference.id,
    reviewOnly: true,
    publishable: false,
  }
}
