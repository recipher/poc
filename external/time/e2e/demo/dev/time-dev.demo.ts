/**
 * Time in the Shell on your personal stage, recorded with its Notifications:
 * you, an Administrator, make Japan's Timesheet Required; Kenji asks for leave and records today; Tom, told by his bell, approves
 * and changes the day; Kenji is told of both, in the bell and the Inbox.
 * Switches User by Impersonation, from the Session `sign-in.ts` saved.
 *
 *   node e2e/demo/voice.ts e2e/demo/dev/script.ts test-results/voice/dev.json
 *   node e2e/demo/dev/time-dev.demo.ts
 *   node e2e/demo/narrate.ts test-results/dev-demo/video.webm \
 *     test-results/dev-demo/cues.json test-results/time-demo-dev.mp4
 *
 * Writes real Time off and a Timesheet day to your local Time database,
 * and real Notifications: reset Time's database before another take.
 */
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from "node:fs";

import { chromium, expect, type Locator, type Page } from "@playwright/test";

import { lines, type LineId } from "./script.ts";

const shell = "http://platform.poc.localhost:5173";
const out = "test-results/dev-demo";
const shots = `${out}/shots`;
mkdirSync(shots, { recursive: true });

const clips = JSON.parse(
  readFileSync("test-results/voice/dev.json", "utf8"),
) as Record<LineId, { file: string; ms: number }>;

const cues: { file: string; at: number }[] = [];
const cuts: { from: number; to: number }[] = [];
let started = 0;
let shot = 0;
const now = () => Date.now() - started;

/** The caption bar and pointer, drawn in the Shell's page alone. */
function overlay() {
  if (window !== window.top) return;
  const ensure = () => {
    if (!document.body) return;
    let bar = document.getElementById("demo-caption");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "demo-caption";
      Object.assign(bar.style, {
        position: "fixed",
        left: "50%",
        transform: "translateX(-50%)",
        maxWidth: "80%",
        padding: "12px 22px",
        borderRadius: "12px",
        background: "rgba(15, 23, 42, 0.88)",
        color: "white",
        font: "500 20px/1.4 system-ui, -apple-system, sans-serif",
        textAlign: "center",
        zIndex: "2147483647",
        pointerEvents: "none",
        boxShadow: "0 8px 24px rgba(0,0,0,0.25)",
        transition: "opacity 200ms",
      });
      document.body.appendChild(bar);
    }
    const text = localStorage.getItem("demo-caption") ?? "";
    if (bar.textContent !== text) bar.textContent = text;
    bar.style.opacity = text ? "1" : "0";
    const top = localStorage.getItem("demo-caption-top") === "1";
    bar.style.top = top ? "60px" : "auto";
    bar.style.bottom = top ? "auto" : "28px";

    if (!document.getElementById("demo-pointer")) {
      const dot = document.createElement("div");
      dot.id = "demo-pointer";
      Object.assign(dot.style, {
        position: "fixed",
        width: "22px",
        height: "22px",
        margin: "-11px 0 0 -11px",
        borderRadius: "50%",
        background: "rgba(239, 68, 68, 0.35)",
        border: "2px solid rgba(239, 68, 68, 0.9)",
        zIndex: "2147483647",
        pointerEvents: "none",
        transition: "transform 120ms",
        left: sessionStorage.getItem("demo-x") ?? "-50px",
        top: sessionStorage.getItem("demo-y") ?? "-50px",
      });
      document.body.appendChild(dot);
    }
  };
  setInterval(ensure, 100);
  document.addEventListener("DOMContentLoaded", ensure);
}

/** Moves the drawn pointer: the mouse over a framed App never reaches it. */
async function pointAt(page: Page, x: number, y: number, pressed = false) {
  await page
    .evaluate(
      ([px, py, down]) => {
        const dot = document.getElementById("demo-pointer");
        if (dot) {
          dot.style.left = `${px}px`;
          dot.style.top = `${py}px`;
          dot.style.transform = down ? "scale(0.6)" : "scale(1)";
        }
        sessionStorage.setItem("demo-x", `${px}px`);
        sessionStorage.setItem("demo-y", `${py}px`);
      },
      [x, y, pressed] as const,
    )
    .catch(() => {});
}

let mouse = { x: 640, y: 360 };
async function click(page: Page, target: Locator, pause = 500) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (box) {
    const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    for (let i = 1; i <= 20; i++) {
      const x = mouse.x + ((to.x - mouse.x) * i) / 20;
      const y = mouse.y + ((to.y - mouse.y) * i) / 20;
      await page.mouse.move(x, y);
      await pointAt(page, x, y);
    }
    mouse = to;
    await page.waitForTimeout(200);
    await pointAt(page, to.x, to.y, true);
  }
  await target.click();
  await pointAt(page, mouse.x, mouse.y);
  await page.waitForTimeout(pause);
}

/** Glides the pointer onto `target` and rests there, clicking nothing. */
async function hover(page: Page, target: Locator, pause = 1000) {
  const box = await target.boundingBox();
  if (box) {
    const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    for (let i = 1; i <= 20; i++) {
      const x = mouse.x + ((to.x - mouse.x) * i) / 20;
      const y = mouse.y + ((to.y - mouse.y) * i) / 20;
      await page.mouse.move(x, y);
      await pointAt(page, x, y);
    }
    mouse = to;
  }
  await page.waitForTimeout(pause);
}

async function type(page: Page, field: Locator, text: string) {
  await click(page, field, 150);
  await field.fill("");
  await field.pressSequentially(text, { delay: 70 });
}

/** Captions on screen, or none, with the narration alone. */
const showCaptions = process.env.DEMO_CAPTIONS === "1";

async function caption(page: Page, given: string, top: boolean) {
  const text = showCaptions ? given : "";
  await page
    .evaluate(
      ([t, atTop]) => {
        localStorage.setItem("demo-caption", t);
        localStorage.setItem("demo-caption-top", atTop ? "1" : "0");
      },
      [text, top] as const,
    )
    .catch(() => {});
}

async function begin(page: Page, id: LineId, { top = false } = {}) {
  const clip = clips[id];
  await caption(page, lines[id].caption, top);
  const at = now();
  cues.push({ file: clip.file, at });
  return {
    async end(breath = 600) {
      const left = at + clip.ms + breath - now();
      if (left > 0) await page.waitForTimeout(left);
      await page.screenshot({
        path: `${shots}/${String(++shot).padStart(2, "0")}-${id}.png`,
      });
    },
  };
}

async function say(page: Page, id: LineId, options?: { top?: boolean }) {
  await (await begin(page, id, options)).end();
}

/** Waits for `until`, cutting the wait from the video. */
async function cut(page: Page, until: () => Promise<void>) {
  await caption(page, "", false);
  const from = now();
  await until();
  await page.waitForTimeout(300);
  cuts.push({ from, to: now() });
}

const menu = (page: Page) =>
  page.locator("header button[aria-haspopup=menu]:visible").last();

/** Impersonates `who` from the Shell's user menu, switching back first. */
async function become(page: Page, who: string) {
  await click(page, menu(page), 600);
  const back = page.getByRole("menuitem", { name: /^Switch back to / });
  if (await back.isVisible()) {
    await click(page, back, 2000);
    await click(page, menu(page), 600);
  }
  await click(page, page.getByRole("menuitem", { name: "Sign in as…" }), 800);
  const dialog = page.getByRole("dialog", { name: "Sign in as…" });
  await click(
    page,
    dialog.getByRole("button").filter({ hasText: who }).first(),
    2500,
  );
  await expect(menu(page)).toContainText(`signed in as ${who}`);
}

const app = (page: Page) => page.locator("iframe").first().contentFrame();
const bell = (page: Page) =>
  page.getByRole("button", { name: /^Notifications, / });

const browser = await chromium.launch();
const context = await browser.newContext({
  storageState: "test-results/dev-auth.json",
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: out, size: { width: 1280, height: 720 } },
});
await context.addInitScript(overlay);
const page = await context.newPage();
started = Date.now();
page.setDefaultTimeout(30_000);

try {
  let step: Awaited<ReturnType<typeof begin>>;
  if (process.env.DEMO_FROM === "inboxOpen") {
    // Only the tail, from Kenji's Inbox at its Time folder, to join onto
    // a take that stopped there.
    await cut(page, async () => {
      await page.goto(`${shell}/home`);
      await menu(page).waitFor();
      if (!(await menu(page).innerText()).includes("signed in as Kenji")) {
        await become(page, "Kenji Watanabe");
      }
      await page.goto(`${shell}/inbox`);
      await app(page).getByRole("link", { name: /^Time/ }).first().click();
      await page.waitForTimeout(2000);
      const box = await app(page)
        .getByRole("link", { name: /^Time/ })
        .first()
        .boundingBox();
      if (box) {
        mouse = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        await page.mouse.move(mouse.x, mouse.y);
        await pointAt(page, mouse.x, mouse.y);
      }
    });
  } else {
    // Warm up, out of the video: the Shell starts Apps' dev servers on demand.
    await cut(page, async () => {
      await page.goto(`${shell}/home`);
      await menu(page).waitFor();
      if ((await menu(page).innerText()).includes("signed in as")) {
        await menu(page).click();
        await page.getByRole("menuitem", { name: /^Switch back to / }).click();
        await page.waitForTimeout(2000);
      }
      await page.goto(`${shell}/time/policies/JP`);
      await app(page).getByRole("table", { name: "Japan Policy" }).waitFor();
    });
    await say(page, "intro");

    // You, an Administrator, set the rules.
    const admin = app(page);
    const grid = admin.getByRole("table", { name: "Japan Policy" });
    await say(page, "policies");
    step = await begin(page, "policyType", { top: true });
    await click(
      page,
      grid.getByRole("button", { name: /^Annual leave: / }).first(),
      1500,
    );
    await step.end();
    await click(page, admin.getByRole("button", { name: "Cancel" }), 800);
    step = await begin(page, "policyTimesheet", { top: true });
    await click(page, grid.getByRole("button", { name: /^Timesheet: / }), 1000);
    const setting = admin.getByRole("dialog");
    await click(page, setting.getByRole("radio", { name: /^Required/ }), 800);
    await expect(setting.getByLabel("Applies from")).toHaveValue("2026-06-15");
    await click(page, setting.getByRole("button", { name: "Save" }), 1200);
    await expect(
      grid.getByRole("button", {
        name: "Timesheet: Required from 15 Jun 2026",
      }),
    ).toBeVisible();
    await step.end();
    step = await begin(page, "entitlements");
    await click(page, admin.getByRole("link", { name: "Entitlements" }), 1500);
    await type(
      page,
      admin.getByRole("searchbox").or(admin.getByRole("textbox")).first(),
      "Kenji",
    );
    await page.waitForTimeout(1500);
    await step.end();

    // Kenji asks, and records today.
    await cut(page, async () => {
      await page.goto(`${shell}/home`);
      await become(page, "Kenji Watanabe");
      await page.goto(`${shell}/time/my-time-off`);
      await app(page).getByRole("region", { name: "Balances" }).waitFor();
    });
    await say(page, "kenji");

    const time = app(page);
    const day = (name: string) =>
      time.getByRole("button", { name: new RegExp(`^${name}:`) });
    step = await begin(page, "request");
    await click(page, day("Monday 7 September 2026"));
    await click(page, day("Friday 11 September 2026"));
    const asking = time.getByRole("form", { name: "Time off" });
    await click(page, asking.getByRole("combobox", { name: "Type" }));
    await click(page, time.getByRole("option", { name: "Annual leave" }), 1200);
    await click(
      page,
      asking.getByRole("button", { name: "Request leave" }),
      800,
    );
    await expect(day("Monday 7 September 2026")).toHaveAccessibleName(
      /Requested/,
    );
    await step.end();

    step = await begin(page, "timesheet");
    await click(page, time.getByRole("link", { name: "My timesheet" }), 1200);
    const today = time.getByRole("row", { name: /^Mon 15 Jun\b/ });
    await click(page, today);
    await type(page, today.getByLabel("Start"), "09:00");
    await today.getByLabel("Start").press("Tab");
    await type(page, today.getByLabel("End"), "17:00");
    await today.getByLabel("End").press("Tab");
    await click(page, today.getByRole("button", { name: "Save" }), 800);
    await expect(today).toContainText("09:00–17:00");
    await step.end();

    // Tom, told by his bell.
    await cut(page, async () => {
      await become(page, "Tom Hughes");
      await page.goto(`${shell}/time/team`);
      await expect(bell(page)).toHaveAccessibleName(/Notifications, [1-9]/, {
        timeout: 90_000,
      });
    });
    step = await begin(page, "tomBell");
    await page.waitForTimeout(1500);
    await click(page, bell(page), 1000);
    await step.end();
    const sheet = page.getByRole("dialog", { name: "Notifications" });
    const asks = sheet.getByRole("link", { name: /Kenji Watanabe asks/ });
    step = await begin(page, "tomSheet", { top: true });
    await asks.waitFor();
    await page.waitForTimeout(1500);
    await click(page, asks, 2500);
    await step.end();

    step = await begin(page, "approve");
    await click(
      page,
      app(page).getByRole("button", { name: "Approve" }).first(),
      1500,
    );
    await step.end();

    step = await begin(page, "correct");
    const tom = app(page);
    await page.keyboard.press("Escape");
    await click(
      page,
      tom
        .getByRole("navigation", { name: "Worker" })
        .getByRole("link", { name: "Timesheet" }),
      1500,
    );
    const kenjisDay = tom.getByRole("row", { name: /^Mon 15 Jun\b/ });
    await click(page, kenjisDay);
    await type(page, tom.getByLabel("Start").first(), "08:00");
    await tom.getByLabel("Start").first().press("Tab");
    await click(page, tom.getByRole("button", { name: "Save" }), 1000);
    await expect(kenjisDay).toContainText("08:00–17:00");
    await step.end();

    step = await begin(page, "teamCalendar");
    // Tom has only Team, so there's no section strip: back by the arrow.
    await click(page, tom.getByRole("link", { name: "Back to Team" }), 1500);
    const upcoming = tom.getByRole("region", { name: "Upcoming time off" });
    await upcoming.waitFor();
    await page.waitForTimeout(2500);
    const luka = upcoming.getByRole("link", { name: /^Luka Kova/ }).first();
    await hover(page, luka);
    // His page, then the request itself on his calendar.
    await click(page, luka, 1500);
    await click(
      page,
      tom.getByRole("button", { name: /^Monday 29 June 2026:/ }),
      2000,
    );
    await step.end();
    await page.keyboard.press("Escape");

    // Kenji, told of both.
    await cut(page, async () => {
      await become(page, "Kenji Watanabe");
      await page.goto(`${shell}/worker`);
      await expect(bell(page)).toHaveAccessibleName(
        /Notifications, [2-9] unread/,
        { timeout: 90_000 },
      );
    });
    step = await begin(page, "kenjiBell", { top: true });
    await click(page, bell(page), 1000);
    await step.end();
    step = await begin(page, "kenjiOpen");
    await click(
      page,
      sheet.getByRole("link", { name: /approved/i }).first(),
      2500,
    );
    await step.end();

    await page.goto(`${shell}/inbox`);
    await page.waitForTimeout(2000);
    step = await begin(page, "inbox");
    await click(
      page,
      app(page).getByRole("link", { name: /^Time/ }).first(),
      1500,
    );
    await step.end();
  }
  step = await begin(page, "inboxOpen");
  await click(
    page,
    app(page)
      .getByText(/changed your timesheet/)
      .first(),
    3000,
  );
  await step.end();

  // Last, Tom on Team, opening Kenji's calendar under the closing line.
  await cut(page, async () => {
    await become(page, "Tom Hughes");
    await page.goto(`${shell}/time/team`);
    await app(page)
      .getByRole("region", { name: "Upcoming time off" })
      .waitFor();
    await page.waitForTimeout(1000);
  });
  step = await begin(page, "outro");
  const team = app(page);
  await click(
    page,
    team.getByRole("link").filter({ hasText: "Kenji Watanabe" }).first(),
    2000,
  );
  await step.end();
} finally {
  await page.screenshot({ path: `${shots}/last.png` }).catch(() => {});
  writeFileSync(`${out}/cues.json`, JSON.stringify({ cues, cuts }, null, 2));
  await context.close();
  await browser.close();
  const video = readdirSync(out).find((name) => name.endsWith(".webm"));
  if (video && video !== "video.webm") {
    renameSync(`${out}/${video}`, `${out}/video.webm`);
  }
}
