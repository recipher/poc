// Runs the spike in Chromium, Firefox and WebKit, third-party cookies
// blocked, with each credential, and prints what worked.
import { chromium, firefox, webkit } from "playwright";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { trigger } from "./server.js";

// Each opens a page with third-party cookies blocked. Chromium's flags don't
// block them; a profile set to "block third-party cookies" does, but only
// in full Chromium, not the headless shell. `cookieInFrame` proves it.
const browsers = {
  chromium: async () => {
    const dir = mkdtempSync(join(tmpdir(), "spike-"));
    mkdirSync(join(dir, "Default"));
    writeFileSync(
      join(dir, "Default", "Preferences"),
      JSON.stringify({
        profile: { cookie_controls_mode: 1, block_third_party_cookies: true },
      }),
    );
    const ctx = await chromium.launchPersistentContext(dir, {
      channel: "chromium",
    });
    return { page: await ctx.newPage(), close: () => ctx.close() };
  },
  firefox: async () => {
    const b = await firefox.launch({
      firefoxUserPrefs: { "network.cookie.cookieBehavior": 1 },
    });
    return { page: await b.newPage(), close: () => b.close() };
  },
  webkit: async () => {
    const b = await webkit.launch(); // blocks third-party cookies by default
    return { page: await b.newPage(), close: () => b.close() };
  },
};
// Are signed login tokens on in this EU environment? Novu's own answer.
const tokenProbe = await fetch("http://127.0.0.1:4802/token", {
  method: "POST",
});
console.log(
  "login token:",
  tokenProbe.status,
  JSON.stringify(await tokenProbe.json()).slice(0, 300),
);

const results = [];
let n = 0;

for (const [name, launch] of Object.entries(browsers)) {
  for (const [site, shell] of [
    ["cross-site", "http://localhost:4801"],
    ["same-site", "http://shell.poc.localhost:4801"],
  ]) {
    const mode = process.env.MODE ?? "hash";
    // WebKit can't resolve *.poc.localhost without hosts entries, and passes
    // the stricter cross-site case anyway.
    if (name === "webkit" && site === "same-site") continue;
    const { page, close } = await launch();
    const sockets = [];
    const failures = [];
    page.on("websocket", (ws) => sockets.push(ws.url().split("?")[0]));
    page.on("requestfailed", (r) =>
      failures.push(`${r.url().split("?")[0]} ${r.failure()?.errorText}`),
    );
    page.on(
      "response",
      (r) =>
        r.status() >= 400 &&
        failures.push(`${r.status()} ${r.url().split("?")[0]}`),
    );
    const row = { browser: name, site, mode };
    try {
      await page.goto(`${shell}/?mode=${mode}`);
      const frame = page.frame({ url: /:4802\// });
      await frame.waitForFunction(() => window.spike?.ready, null, {
        timeout: 20000,
      });
      const before = await frame.evaluate(() => window.spike);
      Object.assign(row, {
        listed: before.list?.length ?? "error",
        unread: before.unread,
        errors: before.errors.join("; "),
        cookieInFrame: before.cookieWrite,
      });
      await page.waitForTimeout(2000); // let the socket connect
      const t = await trigger(`${name}-${site}-${++n}`);
      row.trigger = t.status;
      await frame
        .waitForFunction(
          () =>
            window.spike.events.some(
              (e) => e.name === "notifications.notification_received",
            ),
          null,
          { timeout: 20000 },
        )
        .catch(() => {});
      await page.waitForTimeout(1500);
      const after = await frame.evaluate(() => window.spike.events);
      row.received = after.some(
        (e) => e.name === "notifications.notification_received",
      );
      row.unreadChanged = after
        .filter((e) => e.name === "notifications.unread_count_changed")
        .map((e) => e.result?.total ?? e.result)
        .join(",");
      row.events = [...new Set(after.map((e) => e.name))].join(" ");
      row.sockets = [...new Set(sockets)].join(" ");
    } catch (e) {
      row.errors = String(e.message).split("\n")[0];
    }
    row.failures = [...new Set(failures)].join(" | ");
    results.push(row);
    console.log(JSON.stringify(row));
    await close();
  }
}
process.exit(0);
