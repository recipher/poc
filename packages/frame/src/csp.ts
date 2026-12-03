/** A CSP allowing only `sources` to frame the page. */
export function frameAncestors(sources: string[]): string {
  return `frame-ancestors ${sources.join(" ")}`;
}
