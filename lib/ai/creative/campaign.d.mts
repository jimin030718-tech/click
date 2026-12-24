export function campaign(options: {
  config: { fal?: string; keepRequests?: boolean }
  memo: string
  copy: string
  photo: string | null
  logo: string | null
  usage: { llmCalls: number; imageCalls: number; layerCalls: number; http?: number; falLlmCostUSD?: number | null }
  stage: (label: string) => void
  save: (file: string, value: unknown) => void
  onCopy: (copy: string) => void
  send: typeof fetch
  deliver: (request: { model: string; body: Record<string, unknown> }) => Promise<void>
}): Promise<void>
