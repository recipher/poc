import { existsSync, readFileSync, writeFileSync } from "node:fs";

import type { BrowserContext, Locator, Page } from "@playwright/test";

import { stubUrl, timeUrl, today, type UserName } from "../config.ts";
import { expect, test } from "../test.ts";
import { lines, type LineId } from "./script.ts";

// A walkthrough of Time, recorded as one video, on the e2e suite's seed and
// fixed today (Monday 15 June 2026). One page throughout, switching Users
// at the stub between scenes: Kenji, a Worker, asks for leave and fills in
// his Timesheet; Tom, his Account's Owner, approves it; Alice, an
// Administrator, changes a Policy and adjusts an Entitlement. Each step
// shows its caption from `script.ts` and is held until its narration, made
// beforehand by `voice.ts`, has been spoken.

test.use({ user: "kenji" });

const shots = "test-results/demo/shots";
let shot = 0;

const manifestFile = "test-results/voice/manifest.json";
/** When each line starts in the video, for `narrate.ts` to mix in. */
const cues: { file: string; at: number }[] = [];
let started = 0;

function manifest(): Record<LineId, { file: string; ms: number }> {
  if (!existsSync(manifestFile)) {
    throw new Error(
      `No ${manifestFile}: run \`node e2e/demo/voice.ts\` first.`,
    );
  }
  return JSON.parse(readFileSync(manifestFile, "utf8"));
}
let clips: ReturnType<typeof manifest>;

/** A caption bar and a visible pointer, kept on every page Time serves. */
function overlay() {
  const ensure = () => {
    if (!document.body) return;
    let bar = document.getElementById("demo-caption");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "demo-caption";
      bar.setAttribute("aria-hidden", "true");
      Object.assign(bar.style, {
        position: "fixed",
        left: "50%",
        bottom: "28px",
        top: "auto",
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
    const top = localStorage.getItem("demo-caption-top") === "1";
    bar.style.top = top ? "16px" : "auto";
    bar.style.bottom = top ? "auto" : "28px";
    bar.style.opacity = text ? "1" : "0";

    let dot = document.getElementById("demo-pointer");
    if (!dot) {
      dot = document.createElement("div");
      dot.id = "demo-pointer";
      dot.setAttribute("aria-hidden", "true");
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
  addEventListener(
    "mousemove",
    (event) => {
      const dot = document.getElementById("demo-pointer");
      if (dot) {
        dot.style.left = `${event.clientX}px`;
        dot.style.top = `${event.clientY}px`;
      }
      sessionStorage.setItem("demo-x", `${event.clientX}px`);
      sessionStorage.setItem("demo-y", `${event.clientY}px`);
    },
    true,
  );
  addEventListener(
    "mousedown",
    () => {
      const dot = document.getElementById("demo-pointer");
      if (dot) dot.style.transform = "scale(0.6)";
    },
    true,
  );
  addEventListener(
    "mouseup",
    () => {
      const dot = document.getElementById("demo-pointer");
      if (dot) dot.style.transform = "scale(1)";
    },
    true,
  );
  // Hydration may drop nodes it didn't render: put them back.
  setInterval(ensure, 100);
  document.addEventListener("DOMContentLoaded", ensure);
}

/**
 * Starts the step `id`: shows its caption and starts its narration. The
 * actions between this and `end()` happen while it's spoken; `end()` waits
 * until it has been, with a breath after it.
 */
async function begin(page: Page, id: LineId, { top = false } = {}) {
  const clip = clips[id];
  if (!clip) throw new Error(`No narration for ${id}: run voice.ts again.`);
  await page.evaluate(
    ([t, atTop]) => {
      localStorage.setItem("demo-caption", t);
      localStorage.setItem("demo-caption-top", atTop ? "1" : "0");
    },
    [lines[id].caption, top] as const,
  );
  const at = Date.now() - started;
  cues.push({ file: clip.file, at });
  return {
    async end(breath = 600) {
      const left = at + clip.ms + breath - (Date.now() - started);
      if (left > 0) await page.waitForTimeout(left);
      await page.screenshot({
        path: `${shots}/${String(++shot).padStart(2, "0")}-${id}.png`,
      });
    },
  };
}

/** A step whose narration plays over a still page. */
async function say(page: Page, id: LineId, options?: { top?: boolean }) {
  await (await begin(page, id, options)).end();
}

/** Glides the pointer to `target`, then clicks it. */
async function click(page: Page, target: Locator, pause = 500) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
      steps: 25,
    });
    await page.waitForTimeout(250);
  }
  await target.click();
  await page.waitForTimeout(pause);
}

/** Types into `field` a key at a time, as a person would. */
async function type(page: Page, field: Locator, text: string) {
  await click(page, field, 150);
  await field.fill("");
  await field.pressSequentially(text, { delay: 70 });
}

/** Signs out at the stub and signs in again as `user`, then opens `path`. */
async function signInAs(
  context: BrowserContext,
  page: Page,
  user: UserName,
  path: string,
) {
  await context.clearCookies();
  const response = await context.request.post(`${stubUrl}/__test/session`, {
    data: { user },
  });
  expect(response.ok()).toBe(true);
  await open(page, path);
}

async function open(page: Page, path: string) {
  await page.goto(`${timeUrl}${path}`);
  await page.waitForLoadState("networkidle");
}

const day = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^${name}:`) });

test("Time, a walkthrough", async ({ page, context }) => {
  clips = manifest();
  // The video starts with the page, a moment before this.
  started = Date.now();
  await context.addInitScript(overlay);
  await page.clock.setFixedTime(new Date(`${today}T10:00:00`));

  // Kenji, a Worker.
  await open(page, "/my-time-off");
  await say(page, "intro");
  await say(page, "calendar");
  await page.getByRole("region", { name: "Balances" }).scrollIntoViewIfNeeded();
  await say(page, "balances");

  let step = await begin(page, "pickDays");
  await page.waitForTimeout(1200);
  await click(page, day(page, "Monday 7 September 2026"));
  await click(page, day(page, "Friday 11 September 2026"));
  const asking = page.getByRole("form", { name: "Time off" });
  await click(page, asking.getByRole("combobox", { name: "Type" }));
  await click(page, page.getByRole("option", { name: "Annual leave" }));
  await step.end();
  await say(page, "counts", { top: true });
  await click(page, asking.getByRole("button", { name: "Request leave" }), 600);
  await expect(day(page, "Monday 7 September 2026")).toHaveAccessibleName(
    /Requested/,
  );
  await say(page, "requested");

  await click(page, page.getByRole("link", { name: "My timesheet" }), 800);
  await page.waitForLoadState("networkidle");
  await say(page, "missing");
  const missing = page.getByRole("region", { name: "Missing" });
  await click(page, missing.getByRole("link", { name: "Mon 1 Jun" }), 800);
  const row = (name: string) =>
    page
      .getByRole("region", { name: "Week sheet" })
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name, exact: true }) });
  step = await begin(page, "recordDay");
  await click(page, row("Mon 1 Jun"));
  const monday = row("Mon 1 Jun");
  await type(page, monday.getByLabel("Start"), "09:00");
  await monday.getByLabel("Start").press("Tab");
  await type(page, monday.getByLabel("End"), "12:30");
  await monday.getByLabel("End").press("Tab");
  await click(page, monday.getByRole("button", { name: "+ Stretch" }));
  await type(page, monday.getByLabel("Start").nth(1), "13:15");
  await monday.getByLabel("Start").nth(1).press("Tab");
  await type(page, monday.getByLabel("End").nth(1), "17:30");
  await monday.getByLabel("End").nth(1).press("Tab");
  await step.end();
  await click(page, monday.getByRole("button", { name: "Save" }), 800);
  step = await begin(page, "sameAs");
  await page.waitForTimeout(1500);
  await click(
    page,
    row("Wed 3 Jun").getByRole("button", { name: "Same as Tue 2 Jun" }),
  );
  await step.end();

  // Tom, the Account's Owner.
  await signInAs(context, page, "tom", "/team");
  await say(page, "team");
  await say(page, "glance");
  const kenji = page
    .getByRole("region", { name: "Team" })
    .getByRole("link", { name: /Kenji Watanabe/ });
  await click(page, kenji, 1200);
  await page.waitForLoadState("networkidle");
  const selected = page.getByRole("region", { name: "Selected worker" });
  const request = selected
    .getByRole("region", { name: "To decide" })
    .getByRole("article");
  await request.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 250);
  await page.waitForTimeout(600);
  await say(page, "request");
  step = await begin(page, "approved");
  await click(page, request.getByRole("button", { name: "Approve" }), 600);
  await step.end();
  await click(
    page,
    selected
      .getByRole("navigation", { name: "Worker" })
      .getByRole("link", { name: "Timesheet" }),
    1000,
  );
  await page.waitForLoadState("networkidle");
  for (let i = 0; i < 2; i++) {
    await click(page, page.getByRole("link", { name: "Previous week" }), 800);
  }
  await page.mouse.wheel(0, 300);
  await say(page, "teamTimesheet");

  // Alice, an Administrator.
  await signInAs(context, page, "alice", "/policies/GB");
  await say(page, "policies");
  const grid = page.getByRole("table", { name: "United Kingdom Policy" });
  await click(
    page,
    grid.getByRole("button", { name: /^Annual leave: 28 days a year/ }),
    800,
  );
  const setting = page.getByRole("dialog");
  await say(page, "typeSettings", { top: true });
  step = await begin(page, "allowance", { top: true });
  await type(
    page,
    setting.getByRole("spinbutton", { name: "Allowance" }),
    "30",
  );
  await click(page, setting.getByRole("button", { name: "Save" }), 800);
  await step.end();

  await open(page, "/policies/entitlements?q=Hannah");
  await say(page, "entitlements");
  step = await begin(page, "adjust");
  const cell = page.getByRole("button", {
    name: "Adjust Hannah Price’s Annual leave",
  });
  await click(page, cell, 800);
  const adjusting = page.getByRole("dialog");
  await type(page, adjusting.getByRole("spinbutton", { name: "Days" }), "2");
  await type(
    page,
    adjusting.getByRole("textbox", { name: "Reason" }),
    "Long service award",
  );
  await click(page, adjusting.getByRole("button", { name: "Adjust" }), 800);
  await step.end();
  await say(page, "outro");
  writeFileSync("test-results/demo/cues.json", JSON.stringify(cues, null, 2));
});
