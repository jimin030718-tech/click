export class StudioError extends Error {}
type FalRequest = { model: string; body: Record<string, unknown> }
export function imageRequest(
  prompt: string,
  photo: string | null,
  options?: { fullCanvas?: boolean; transparent?: boolean; aspectRatio?: string; thinkingLevel?: string },
): FalRequest
/** 기획 호출의 횟수와 비용. falLlmCostUSD 는 응답에 금액이 없으면 null, 응답을 못 받았으면 없음 */
export type PlanUsage = { llmCalls: number; http?: number; falLlmCostUSD?: number | null }
type PlanInput = { type: "text"; text: string } | { type: "image"; mime_type: string; data: string }
export function createTransport(
  config: { fal: string; keepRequests: false; provider: "fal-openrouter"; model: string },
  send?: typeof fetch,
): { plan(system: string, input: string | PlanInput[], schema: object, usage: PlanUsage): Promise<unknown> }
export function separateRequest(source: string, parts: { description: string }[]): FalRequest
