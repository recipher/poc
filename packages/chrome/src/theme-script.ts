// The theme's head script, apart from `theme`'s hooks so a React Server
// Component (Admin's root layout) can render it: nothing here imports React.

// Each package's own host-only cookie: each package has its own hostname.
export const THEME_COOKIE = "theme";

export const DARK_QUERY = "(prefers-color-scheme: dark)";

/**
 * The inline script for every package's `<head>`, before anything paints:
 * it sets the `dark` class and `color-scheme` on `<html>` from the cookie or,
 * with no choice, the system. At the top level it shows the theme again when
 * the system changes, and when the tab is looked at again, to catch up with a
 * choice made in another tab. In a frame it applies the theme once and leaves
 * the rest to the Shell. A plain string, so the server and the browser render
 * the same thing.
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
