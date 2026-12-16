/**
 * Opens a browser at the dev Shell for you to sign in. As soon as the Shell
 * shows its header, signed in, it saves the Session (cookies included) to
 * `test-results/dev-auth.json` for the dev demo, and closes.
 */
import { chromium } from "@playwright/test";

const shell = "http://platform.poc.localhost:5173";
const browser = await chromium.launch({ headless: false });
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
});
const page = await context.newPage();
await page.goto(`${shell}/home`);
console.log("Sign in in the opened window; it closes itself once you're in.");

for (;;) {
  await page.waitForTimeout(1000);
  if (page.isClosed()) throw new Error("The window was closed before sign-in.");
  const onShell = new URL(page.url()).origin === shell;
  const header = await page
    .locator("header button")
    .count()
    .catch(() => 0);
  if (onShell && header > 0) break;
}
await page.waitForTimeout(2000);
await context.storageState({ path: "test-results/dev-auth.json" });
await page.screenshot({ path: "test-results/dev-signed-in.png" });
console.log("Saved the Session.");
await browser.close();
