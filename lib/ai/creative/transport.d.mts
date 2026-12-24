export class StudioError extends Error {}
type FalRequest = { model: string; body: Record<string, unknown> }
export function imageRequest(
  prompt: string,
  photo: string | null,
  options?: { transparent?: boolean; aspectRatio?: string; thinkingLevel?: string },
): FalRequest
export function separateRequest(source: string, parts: { description: string }[]): FalRequest
