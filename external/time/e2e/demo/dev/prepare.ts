/**
 * Readies the dev stage for a take, as you, an Administrator: Japan's
 * Timesheet Required from the demo's today, and Kenji's and Tom's Time
 * Notifications marked Done, so their bells start at nothing.
 */
import { chromium, expect, type Page } from "@playwright/test";

const shell = "http://platform.poc.localhost:5173";
const browser = await chromium.launch();
const context = await browser.newContext({
  storageState: "test-results/dev-auth.json",
  viewport: { width: 1280, height: 720 },
});
const page = await context.newPage();
page.setDefaultTimeout(30_000);
const app = (p: Page) => p.locator("iframe").first().contentFrame();
const menu = (p: Page) =>
  p.locator("header button[aria-haspopup=menu]:visible").last();

async function become(who: string | null) {
  await page.goto(`${shell}/home`);
  await menu(page).waitFor();
  if ((await menu(page).innerText()).includes("signed in as")) {
    await menu(page).click();
    await page.getByRole("menuitem", { name: /^Switch back to / }).click();
    await page.waitForTimeout(2000);
  }
  if (!who) return;
  await menu(page).click();
  await page.getByRole("menuitem", { name: "Sign in as…" }).click();
  await page
    .getByRole("dialog", { name: "Sign in as…" })
    .getByRole("button")
    .filter({ hasText: who })
    .first()
    .click();
  await expect(menu(page)).toContainText(`signed in as ${who}`);
}

const step = process.argv[2];
if (step === "japan") {
  await become(null);
  await page.goto(`${shell}/time/policies/JP`);
  const grid = app(page).getByRole("table", { name: "Japan Policy" });
  await grid.getByRole("button", { name: /^Timesheet: / }).click();
  const setting = app(page).getByRole("dialog");
  await setting.getByRole("radio", { name: /^Required/ }).check();
  await setting.getByLabel("Applies from").fill("2026-06-15");
  await setting.getByRole("button", { name: "Save" }).click();
  await expect(
    grid.getByRole("button", { name: "Timesheet: Required from 15 Jun 2026" }),
  ).toBeVisible();
  console.log("Japan: Timesheet Required from 15 Jun 2026");
} else if (step === "list") {
  await become(null);
  await menu(page).click();
  await page.getByRole("menuitem", { name: "Sign in as…" }).click();
  await page.waitForTimeout(30000);
  console.log(await page.getByRole("dialog").innerText());
  await page.keyboard.press("Escape");
} else if (step === "done") {
  // Everything in their Inbox's All Apps marked Done, a page at a time.
  await become(process.argv[3]);
  await page.goto(`${shell}/inbox`);
  const inbox = app(page);
  await inbox.getByText("The Inbox keeps the last 30 days.").waitFor();
  await page.waitForTimeout(3000);
  for (let i = 0; i < 10; i++) {
    const all = inbox.getByRole("checkbox").first();
    if (!(await inbox.getByRole("checkbox").nth(1).isVisible())) break;
    await all.click();
    await inbox.getByRole("button", { name: "Mark done" }).click();
    await page.waitForTimeout(3000);
  }
  console.log(`${process.argv[3]}: Inbox cleared`);
  console.log(await inbox.locator("body").innerText());
} else if (step === "look") {
  await become(process.argv[3]);
  await page.goto(`${shell}/inbox`);
  await page.waitForTimeout(4000);
  console.log(await app(page).locator("body").innerText());
  await page.screenshot({ path: "test-results/inbox-look.png" });
}
await become(null);
await context.storageState({ path: "test-results/dev-auth.json" });
await browser.close();
