/**
 * The `ILIKE` pattern for a case-insensitive substring match on `query`, or
 * `undefined` when the query is blank, so the caller adds no condition.
 * `\`, `%` and `_` are escaped so they match themselves.
 */
export function contains(query: string): string | undefined {
  const needle = query.trim();
  if (needle === "") return undefined;
  return `%${needle.replace(/[\\%_]/g, "\\$&")}%`;
}
