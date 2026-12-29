/** PROTOTYPE: checks B's bar never moves, and that leaving a setting keeps what's typed. */
import { chromium } from "@playwright/test";
import { stubUrl, timeUrl } from "../e2e/config.ts";
const out = new URL("./shots/", import.meta.url).pathname;
const browser = await chromium.launch();
const c = await browser.newContext({
  ignoreHTTPSErrors: true,
  viewport: { width: 1440, height: 900 },
});
await c.request.post(`${stubUrl}/__test/session`, { data: { user: "alice" } });
const p = await c.newPage();
p.setDefaultTimeout(8000);
p.on("pageerror", (e) => console.log("PAGE ERROR", e.message.slice(0, 300)));
await p.goto(`${timeUrl}/policies/set-up/PH?variant=B`, { timeout: 30000 });
await p.waitForLoadState("networkidle");
const main = p.getByRole("main");
const title = () => main.locator("section h3").first().innerText();
const next = main.getByRole("button", { name: "Next", exact: true });
const list = (name: RegExp) =>
  main
    .getByRole("navigation", { name: "Settings" })
    .getByRole("button", { name })
    .click();
const heading = (name: string) =>
  main.locator("section h3", { hasText: new RegExp(`^${name}$`) }).waitFor();
const spots = new Set<string>();
const visited: string[] = [];
try {
  // Next all the way through, changing nothing.
  for (let i = 0; i < 60; i++) {
    visited.push(await title());
    if (!(await next.isVisible())) break;
    const b = (await next.boundingBox())!;
    spots.add([b.x, b.y, b.width].map(Math.round).join());
    await next.click();
  }
  const add = (await main
    .getByRole("button", { name: "Add Policy" })
    .boundingBox())!;
  spots.add([add.x, add.y, add.width].map(Math.round).join());
  console.log(
    "ends at",
    visited.at(-1),
    "after",
    visited.length,
    "| places the button was:",
    [...spots].join(" / "),
  );
  console.log(
    "untouched:",
    await main
      .getByText(/\d+ changes?$/)
      .first()
      .innerText(),
  );
  console.log("stopped twice at:", visited.length - new Set(visited).size);
  // Typed, then left by the list: kept.
  await list(/^Annual leave/);
  await main.getByRole("button", { name: "Set here" }).click();
  await main.getByLabel("Allowance", { exact: true }).fill("30");
  await p.screenshot({ path: `${out}B7-bar.png` });
  await list(/^Holidays/);
  await heading("Holidays");
  console.log(
    "kept 30:",
    await main
      .getByRole("navigation", { name: "Settings" })
      .getByText(/^30 days a year/)
      .count(),
  );
  // Steps, by their tab: Back to their Type, Next on to the one after it.
  const steps = main.getByRole("button", { name: "Steps", exact: true });
  const addStep = main.getByRole("button", { name: "Add a Step" });
  await list(/^Annual leave/);
  await steps.click();
  await addStep.waitFor();
  await main.getByRole("button", { name: "Back", exact: true }).click();
  await main.getByLabel("Allowance", { exact: true }).waitFor();
  await steps.click();
  await addStep.waitFor();
  await next.click();
  await heading("Carer’s leave");
  console.log("Steps: Back to Annual leave, Next to", await title());
  // Wrong, then Next: stays and says so.
  await list(/^Leave year starts/);
  await main.getByRole("button", { name: "Set here" }).click();
  await main.getByLabel("Day", { exact: true }).fill("40");
  await next.click();
  await main.getByText(/Put right/).waitFor();
  await p.screenshot({ path: `${out}B8-refused.png` });
  console.log("refused, still at:", await title());
  await main.getByRole("button", { name: "leave it as it was" }).click();
  await heading("Holidays");
  console.log(
    "left it:",
    await main
      .getByText(/\d+ changes?$/)
      .first()
      .innerText(),
  );
  // Review from the bar, without scrolling; typed changes go with you.
  const review = main.getByRole("button", { name: /^Review \d+ change/ });
  await list(/^Timesheet/);
  await main.getByRole("button", { name: "Set here" }).click();
  await main.getByRole("radio", { name: /^Optional/ }).check();
  const box = (await review.boundingBox())!;
  console.log(
    "Review on screen:",
    box.y + box.height <= 900,
    "scrolled:",
    await p.evaluate(() => scrollY),
  );
  await review.click();
  await heading("Review");
  console.log(
    "Timesheet in the review:",
    await main
      .getByRole("list", { name: "Changes" })
      .getByText("Timesheet", { exact: true })
      .count(),
  );
  await list(/^Start from/);
  await main.getByRole("radio", { name: /copy of what another/ }).check();
  await main.getByRole("combobox", { name: "Policy to copy" }).click();
  await p
    .getByRole("option", { name: /in the Netherlands/ })
    .first()
    .click();
  await main.getByText(/^Copies \d+ setting/).waitFor();
  console.log(
    "copying:",
    await main.getByRole("combobox", { name: "Policy to copy" }).innerText(),
    "| list says:",
    (
      await main
        .getByRole("navigation", { name: "Settings" })
        .getByRole("button", { name: /^Start from/ })
        .innerText()
    ).replace(/\s+/g, " "),
  );
  await p.screenshot({ path: `${out}B10-copy.png` });
  await main.getByRole("radio", { name: /template/ }).check();
  await list(/^Annual leave/);
  // Two withdrawn, one of them chosen.
  await list(/^Parental leave/);
  await main.getByRole("button", { name: "Withdrawn", exact: true }).click();
  await list(/^Annual leave/);
  await main.getByRole("button", { name: "Withdrawn", exact: true }).click();
  console.log(
    "withdrawn in the list:",
    await main
      .getByRole("navigation", { name: "Settings" })
      .getByText("Withdrawn here")
      .count(),
  );
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}B9-changed.png` });
  await p.evaluate(() => document.documentElement.classList.add("dark"));
  await p.waitForTimeout(200);
  await p.screenshot({ path: `${out}B9-dark.png` });
} catch (e) {
  console.log("FAILED at", await title(), (e as Error).message.slice(0, 400));
  await p.screenshot({ path: `${out}B-failed.png` });
}
await browser.close();
