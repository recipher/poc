import { isLinkKey, isShellPath } from "@poc/tools";

/**
 * A Tool's `result` with each Shell path under a link's key made a full
 * address on the Shell at `shellUrl`, and everything else as it was.
 */
export function withFullLinks(result: unknown, shellUrl: string): unknown {
  if (Array.isArray(result)) {
    return result.map((each) => withFullLinks(each, shellUrl));
  }
  if (typeof result !== "object" || result === null) return result;
  return Object.fromEntries(
    Object.entries(result).map(([key, value]) => [
      key,
      isLinkKey(key) && typeof value === "string" && isShellPath(value)
        ? new URL(shellUrl).origin + value
        : withFullLinks(value, shellUrl),
    ]),
  );
}
