/**
 * Draws one example on an empty page: the one the address names, for the
 * gallery's page to frame, or the one Playwright's `mount` asks for.
 */
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { applyTheme, loadExample, preferredTheme } from "./examples.ts";
import type { Theme } from "./examples.ts";
import "./gallery.css";

declare global {
  interface Window {
    /** What Playwright's `mount` fixture calls, with these names. */
    mount: (params: { story: string }) => Promise<void>;
    unmount: () => void;
  }
}

const address = new URLSearchParams(location.search);
const theme = (address.get("theme") as Theme | null) ?? preferredTheme();
applyTheme(theme);

let failure: unknown;
const container = document.getElementById("root")!;
container.className = "p-6";
const root = createRoot(container, {
  onUncaughtError: (error) => {
    failure = error;
  },
});

window.mount = async ({ story }) => {
  const Example = await loadExample(story);
  failure = undefined;
  // Drawn, effects and all, by the time `mount` returns.
  flushSync(() => root.render(<Example theme={theme} />));
  if (failure) throw failure;
};
window.unmount = () => root.render(null);

const example = address.get("example");
if (example) await window.mount({ story: example });
