// The theme's head script and cookie, apart from `theme`'s hooks so a React
// Server Component (Access's root layout) can render the one and read the
// other: nothing here imports React.

// Each package's own host-only cookie: each package has its own hostname.
export const THEME_COOKIE = "theme";

export type Theme = "light" | "dark";

export function readTheme(cookieHeader: string | null): Theme | undefined {
  for (const part of cookieHeader?.split(";") ?? []) {
    const [name, value] = part.trim().split("=");
    if (name === THEME_COOKIE && (value === "light" || value === "dark")) {
      return value;
    }
  }
  return undefined;
}

export const DARK_QUERY = "(prefers-color-scheme: dark)";

/**
 * Inline `<head>` script applied before first paint. Plain string so SSR and
 * client render identically; framed Apps apply once and defer updates to the Shell.
 */
export const themeScript = `(function () {
  var root = document.documentElement;
  var system = window.matchMedia("${DARK_QUERY}");
  function show() {
    var chosen = document.cookie.match(/(?:^|;\\s*)${THEME_COOKIE}=(light|dark)(?:;|$)/);
    var dark = chosen ? chosen[1] === "dark" : system.matches;
    root.classList.toggle("dark", dark);
    root.style.colorScheme = dark ? "dark" : "light";
  }
  show();
  if (window.parent !== window) return;
  system.addEventListener("change", show);
  document.addEventListener("visibilitychange", show);
})();`;
