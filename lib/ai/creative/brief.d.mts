export function interpret(
  memo: string,
  written?: string,
): { error: string; lines?: never } | { error?: never; lines: string[] }
