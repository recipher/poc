// shadcn's SidebarProvider writes this cookie whenever the sidebar is toggled.
const SIDEBAR_COOKIE = "sidebar_state";

/**
 * Reads whether the sidebar was left in full mode, so the server renders it
 * the same way. Defaults to minimal when the cookie is missing.
 */
export function readSidebarOpen(cookieHeader: string | null): boolean {
  for (const part of cookieHeader?.split(";") ?? []) {
    const [name, value] = part.trim().split("=");
    if (name === SIDEBAR_COOKIE) return value === "true";
  }
  return false;
}
