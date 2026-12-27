export function interpret(
  memo: string,
  written?: string,
  options?: { checked?: boolean },
): { error: string; lines?: never } | { error?: never; lines: string[] }
