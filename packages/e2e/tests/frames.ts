import {
  expect,
  type FrameLocator,
  type Locator,
  type Page,
} from "@playwright/test";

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

/**
 * Clicks `trigger` until `surface` shows: a click that lands before the
 * page hydrates does nothing. It doesn't click again once `surface` shows,
 * since a modal surface's overlay takes the clicks outside it.
 */
export async function open(trigger: Locator, surface: Locator) {
  await expect(async () => {
    if (!(await surface.isVisible())) await trigger.click({ timeout: 2000 });
    await expect(surface).toBeVisible({ timeout: 1000 });
  }).toPass();
}

/** The toast an App shows in its own frame, apart from its pages' live regions. */
export function toast(app: FrameLocator) {
  return app.getByRole("region", { name: /Notifications/ }).getByRole("status");
}
