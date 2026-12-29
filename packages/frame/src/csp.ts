export function frameAncestors(sources: string[]): string {
  return `frame-ancestors ${sources.join(" ")}`;
}
