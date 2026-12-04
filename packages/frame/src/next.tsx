/**
 * `@poc/frame`'s Next.js adapter, in the browser (ADR 0009): the App-side
 * hooks for a client component under the root layout, which passes them the
 * Shell's origin from `frameData` (`@poc/frame/next.server`), and the Bridge
 * fallback for the root layout itself.
 */
import { usePathname, useSearchParams } from "next/navigation";
import { useSyncExternalStore } from "react";

import * as core from "./core/app";
import type { ThemeMessage } from "./message";

/**
 * For the App's root layout's `<head>`, straight after its meta tags, with
 * `frameData`'s script: the client-side fallback that turns a top-level load
 * into the Bridge. Keep it in the server layout: React warns about a script
 * a client component creates, though not one it hydrates. Renders nothing
 * without a Shell.
 */
export function BridgeFallback({ script }: { script: string | undefined }) {
  if (!script) return null;
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

function onHashChange(changed: () => void) {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
}

/**
 * For a client component under the App's root layout, rendered on every
 * page and on the not-found and error pages: tells the Shell at
 * `shellOrigin` where the App is (a Location report) after every navigation,
 * a change of fragment included, and whenever the Shell asks. Does nothing
 * at the top level or without a Shell origin.
 *
 * Next's router tracks the path and query but not the fragment, and updates
 * the browser's address only once it has rendered the new page, so each
 * report reads the whole Location from the browser as it's sent, after that.
 * The router's path and query, and the browser's fragment, say when.
 */
export function useShellReport(shellOrigin: string | undefined) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const hash = useSyncExternalStore(
    onHashChange,
    () => window.location.hash,
    () => "",
  );

  core.useBrowserLocationReport(shellOrigin, [pathname, search, hash]);
}

/**
 * Beside {@link useShellReport}: calls `onTheme` with each theme the Shell at
 * `shellOrigin` sends (`poc:theme`, ADR 0007), `null` meaning the system's.
 * Inert without a Shell origin, so in Isolation. Each App passes
 * `@poc/chrome`'s `chooseTheme`.
 */
export function useShellTheme(
  shellOrigin: string | undefined,
  onTheme: (theme: ThemeMessage["theme"]) => void,
) {
  core.useShellTheme(shellOrigin, onTheme);
}
