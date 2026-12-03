/**
 * The query parameter a bridge adds to the shell's URL to tell the shell it's
 * framed by an app's bridge rather than loaded at the top level.
 */
export const shellParam = "_shell";

/**
 * Whether the shell is framed by a bridge. A marked URL loaded at the top level
 * (a pasted link, say) isn't: browsers send `Sec-Fetch-Dest: document` for it.
 */
export function isBridged(request: Request): boolean {
  return (
    new URL(request.url).searchParams.get(shellParam) === "bridge" &&
    request.headers.get("Sec-Fetch-Dest") !== "document"
  );
}

/** `search` without the bridge marker, e.g. to pass on to a framed app. */
export function withoutShellParam(search: string): string {
  const params = new URLSearchParams(search);
  params.delete(shellParam);
  const rest = params.toString();
  return rest ? `?${rest}` : "";
}

/** `search` with the bridge marker, to keep a bridged shell marked. */
export function withShellParam(search: string): string {
  const params = new URLSearchParams(search);
  params.set(shellParam, "bridge");
  return `?${params}`;
}
