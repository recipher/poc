import { useSyncExternalStore } from "react";

/** The two themes, from `@poc/ui`'s light tokens and its `.dark` ones. */
export type Theme = "light" | "dark";

// Each package's own host-only cookie: each package has its own hostname.
const THEME_COOKIE = "theme";

const DARK_QUERY = "(prefers-color-scheme: dark)";

/**
 * Reads the theme chosen in this package, from a request's `Cookie` header
 * or `document.cookie`. Undefined with no choice: the page follows the system.
 */
export function readTheme(cookieHeader: string | null): Theme | undefined {
  for (const part of cookieHeader?.split(";") ?? []) {
    const [name, value] = part.trim().split("=");
    if (name === THEME_COOKIE && (value === "light" || value === "dark")) {
      return value;
    }
  }
  return undefined;
}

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

const YEAR = 60 * 60 * 24 * 365;

/** Shows `theme` on `<html>`, as the head script does. */
function show(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
}

// Told of every choice, even one that leaves the shown theme as it was.
const listeners = new Set<() => void>();

/**
 * Stores `theme` as this package's choice, or forgets it given `null`, and
 * shows it at once: shown from the argument rather than the cookie, so it
 * shows even where the cookie can't be written (a framed App in Safari).
 */
export function chooseTheme(theme: Theme | null) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  const lifetime = theme ? YEAR : 0;
  document.cookie = `${THEME_COOKIE}=${theme ?? ""}; Max-Age=${lifetime}; Path=/; SameSite=Lax${secure}`;
  show(theme ?? (window.matchMedia(DARK_QUERY).matches ? "dark" : "light"));
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void) {
  // The head script and chooseTheme both change `<html>`'s class.
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  // Another tab's choice can leave the shown theme as it was.
  document.addEventListener("visibilitychange", onChange);
  listeners.add(onChange);
  return () => {
    observer.disconnect();
    document.removeEventListener("visibilitychange", onChange);
    listeners.delete(onChange);
  };
}

// A string, not an object: useSyncExternalStore compares snapshots with
// Object.is and needs the same value back while nothing has changed, which a
// fresh object on each call never is (it would re-render forever).
type Snapshot = `${Theme}/${Theme | "system"}`;

function snapshot(): Snapshot {
  const shown = document.documentElement.classList.contains("dark")
    ? "dark"
    : "light";
  return `${shown}/${readTheme(document.cookie) ?? "system"}`;
}

/**
 * The theme `<html>` shows, and the one chosen in this package (undefined
 * when it follows the system). `chosen` is the server's reading of the
 * cookie (`readTheme`), for the server render and hydration; the browser
 * corrects both from `<html>` and the cookie afterwards.
 */
export function useTheme(chosen?: Theme): {
  shown: Theme;
  chosen: Theme | undefined;
} {
  const value = useSyncExternalStore<Snapshot>(
    subscribe,
    snapshot,
    () => `${chosen ?? "light"}/${chosen ?? "system"}`,
  );
  const [shown, choice] = value.split("/") as [Theme, Theme | "system"];
  return { shown, chosen: choice === "system" ? undefined : choice };
}
