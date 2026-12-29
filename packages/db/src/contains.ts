export function contains(query: string): string | undefined {
  const needle = query.trim();
  if (needle === "") return undefined;
  return `%${needle.replace(/[\\%_]/g, "\\$&")}%`;
}
