/** PROTOTYPE: `npx tsx prototype-harness/shots.ts`: drives each variant, in parallel, into `shots/`. */
import { type Browser, chromium, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { stubUrl, timeUrl } from "../e2e/config.ts";

const out = new URL("./shots/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const browser: Browser = await chromium.launch();
const start = async (name: string, path: string) => {
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 900 },
  });
  await context.request.post(`${stubUrl}/__test/session`, {
    data: { user: "alice" },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) =>
    console.log(name, "PAGE ERROR", e.message.slice(0, 300)),
  );
  await page.goto(timeUrl + path, { timeout: 30000 });
  await page.waitForLoadState("networkidle");
  return page;
};
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(250);
  const seen = await page.evaluate(() => ({
    dialogs: document.querySelectorAll("[role=dialog]").length,
    scrollers: [...document.querySelectorAll("main *")].filter(
      (e) =>
        /auto|scroll/.test(getComputedStyle(e).overflowY) &&
        e.scrollHeight > e.clientHeight + 1,
    ).length,
    sideways: document.documentElement.scrollWidth - innerWidth,
    height: document.documentElement.scrollHeight,
  }));
  console.log(name, JSON.stringify(seen));
  await page.screenshot({ path: `${out}${name}.png` });
};
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("main").getByRole("button", { name }).first().click();
const url = (v: string) => `/policies/set-up/PH?variant=${v}`;

const jobs: Record<string, () => Promise<void>> = {
  A: async () => {
    const p = await start("A", url("A"));
    await p.getByRole("radio", { name: /template/ }).check();
    await shot(p, "A1-start");
    await button(p, /^Next/);
    await shot(p, "A2-base");
    await button(p, /^Next/);
    await shot(p, "A3-leave");
    await p
      .getByRole("listitem", { name: "Annual leave", exact: true })
      .getByRole("button", { name: /^(Change|Edit)$/ })
      .click();
    await shot(p, "A4-editing");
    await button(p, "Done");
    await p.getByRole("button", { name: /^Next/ }).waitFor();
    await button(p, /^5?\s*Review/);
    await shot(p, "A5-review");
    await button(p, "Add Policy");
    await shot(p, "A6-added");
  },
  B: async () => {
    const p = await start("B", url("B"));
    await shot(p, "B1-start");
    await button(p, /^Leave year starts/);
    await button(p, "Set here");
    await shot(p, "B2-leave-year");
    await button(p, "Done");
    await p
      .getByRole("heading", { name: "Holidays", exact: true, level: 3 })
      .waitFor();
    await button(p, /^Annual leave/);
    await button(p, "Set here");
    await shot(p, "B3-annual");
    await button(p, "Steps");
    await shot(p, "B4-steps");
    await button(p, /^Review and add/);
    await shot(p, "B5-review");
  },
  C: async () => {
    const p = await start("C", url("C"));
    await p.getByRole("combobox", { name: "Start from" }).click();
    await p.getByRole("option", { name: /template/ }).click();
    await shot(p, "C1-sheet");
    await button(p, "Set Annual leave");
    await shot(p, "C2-annual");
    await button(p, "Set Leave year starts");
    await shot(p, "C3-leave-year");
    await button(p, "Done");
    await p.getByRole("button", { name: "Add Policy" }).waitFor();
  },
  other: async () => {
    const p = await start("other", "/policies/PH");
    await p.getByRole("link", { name: "Set it up" }).click();
    await p.waitForURL(/set-up\/PH/);
    await p.goto(
      `${timeUrl}/policies/set-up/US/regions/US-CA?from=template&variant=B`,
    );
    await p.waitForLoadState("networkidle");
    await shot(p, "other-california");
  },
};
await Promise.all(
  Object.entries(jobs).map(([name, job]) =>
    job().catch((e: Error) =>
      console.log(name, "FAILED", e.message.slice(0, 500)),
    ),
  ),
);
await browser.close();
