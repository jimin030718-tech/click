export function unsupportedClaims(
  text: string,
  sources: Map<string, string>,
): string[]

export function repairVisual(text: string, sources: Map<string,string>): { clean:string, removed:{sentence:string,reasons:string[]}[] }
