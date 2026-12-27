// PROTOTYPE, throwaway (#1308): every way × every case in one engine, four at a time.
// Start server.mjs first, then: node run.mjs chromium|firefox|webkit
import * as playwright from "@playwright/test";
import { statSync } from "node:fs";

const engine = playwright[process.argv[2]];
const ways = ["link", "tab", "hidden", "ask", "fetch"];
const cases = ["ok", "big", "cutoff", "expired", "refused", "missing", "unreachable", "recalled", "ended", "signedout"];
const jobs = ways.flatMap((way) => cases.map((scenario) => ({ way, scenario })));
const results = jobs.map(() => "not run");
/** `promise`, or `otherwise` after `ms`: an engine's error page can leave a call hanging. */
const within = (ms, promise, otherwise) =>
  Promise.race([promise.catch(() => otherwise), new Promise((resolve) => setTimeout(resolve, ms, otherwise))]);

const browser = await engine.launch();
async function check({ way, scenario }) {
  const context = await browser.newContext({ acceptDownloads: true });
  try {
    const page = await context.newPage();
    const got = [];
    const watch = (from) => (download) =>
      got.push((async () => {
        const failure = await download.failure();
        return `${from}: "${download.suggestedFilename()}" ${failure ? `FAILED ${failure}` : `${statSync(await download.path()).size}B`}`;
      })());
    const tabs = [];
    page.on("download", watch("download"));
    context.on("page", (tab) => { tabs.push(tab); tab.on("download", watch("download in tab")); });
    await page.goto("http://localhost:4800/");
    const app = page.frameLocator("iframe[title=Files]");
    await app.locator(`input[value=${way}]`).check({ timeout: 5000 });
    await app.locator(`#${scenario}`).click({ timeout: 5000, noWaitAfter: true });
    await page.waitForTimeout(["big", "cutoff"].includes(scenario) ? 8000 : 2500);
    const notice = await within(1500, app.locator("#notice").textContent({ timeout: 1000 }), null);
    const files = await within(3000, Promise.all(got), ["download never settled"]);
    const opened = await Promise.all(tabs.filter((tab) => !tab.isClosed()).map(async (tab) =>
      `${tab.url().split("?")[0] || "(no address)"} ${(await within(700, tab.locator("body").innerText({ timeout: 500 }), "")).slice(0, 40).replaceAll("\n", " ")}`));
    return [notice === null ? "APP REPLACED" : "App kept", notice ?? "-", files.join("; ") || "no file", opened.length ? `tab left: ${opened}` : ""].join(" | ");
  } catch (error) {
    return `ERROR ${String(error).split("\n")[0]}`;
  } finally {
    await within(3000, context.close(), null);
  }
}
let next = 0;
await Promise.all([1, 2, 3, 4].map(async () => {
  while (next < jobs.length) { const at = next++; results[at] = await check(jobs[at]); }
}));
console.log(`## ${process.argv[2]} ${browser.version()}`);
jobs.forEach(({ way, scenario }, at) => console.log(`${way} | ${scenario} | ${results[at]}`));
process.exit(0);
