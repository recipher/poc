import type { FrameLocator, Page } from "@playwright/test";

/** The shell's sidebar, wherever the shell is. */
export function apps(core: Page | FrameLocator) {
  return core.getByRole("navigation", { name: "Apps" });
}

/** The app the shell frames, when the shell is the page. */
export function appIn(page: Page) {
  return page.frameLocator("iframe");
}

/** The shell and the app inside it, when an app's bridge is the page. */
export function bridged(page: Page) {
  const core = page.frameLocator("iframe");
  return { core, app: core.frameLocator("iframe") };
}

/**
 * The URL of the innermost frame showing `origin`, e.g. to check its hash.
 * Skips the page itself, which is on the app's origin when it's a bridge.
 */
export function frameUrl(page: Page, origin: string) {
  return page
    .frames()
    .filter((frame) => frame !== page.mainFrame())
    .map((frame) => frame.url())
    .filter((url) => url.startsWith(origin))
    .at(-1);
}
