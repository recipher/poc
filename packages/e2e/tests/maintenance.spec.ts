import type { Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { maintenanceUrls } from "../stub/config.ts";
import { appIn, apps, bridged } from "./frames";
import { expect, test } from "./test";

// Maintenance (ADR 0048), through the servers `playwright.config.ts` starts
// with `POC_MAINTENANCE` set: the Worker under Maintenance, framed by its
// Shell, at its Own URL and in Isolation; then the whole suite. As alice,
// an Administrator, whom it keeps out like everyone else. In Tokyo, so the
// page's script shows its until, 12:00 UTC, in the browser's time zone.
// Then the Worker back, which the page's check finds and opens. Then
// Planned Maintenance (ADR 0054): the suite's in the Shell, then an App's,
// framed, at its Own URL and in Isolation.

const heading = "Worker is under Maintenance";
const message = "The Worker is moving to a new database.";
const expected = /Expected back 1 Jan 2099, 21:00 GMT\+9 · in \d+ h/;
const rest = "The rest of Pock is still open — pick another App from the menu.";

test.use({ locale: "en-GB", timezoneId: "Asia/Tokyo" });

/**
 * Signs alice in to the suite's Shell, whose Session the Shells under
 * Maintenance share: they're at its hostname, and cookies ignore ports.
 */
async function signInToShell(page: Page) {
  await page.goto(`${urls.shell}/home`);
  await expect(apps(page)).toBeVisible();
}

test.describe("an App under Maintenance", () => {
  test("shows the maintenance page in the Shell's frame, and is marked in the navigation", async ({
    page,
  }) => {
    await signInToShell(page);
    await page.goto(`${maintenanceUrls.shell}/home`);

    const worker = apps(page).getByRole("link", {
      name: "Worker (under Maintenance)",
    });
    await expect(worker).toBeVisible();
    // Account has only Planned Maintenance.
    await expect(
      apps(page).getByRole("link", {
        name: "Account (Maintenance planned)",
        exact: true,
      }),
    ).toBeVisible();
    await worker.click();

    await expect(page).toHaveURL(`${maintenanceUrls.shell}/worker`);
    const app = appIn(page);
    await expect(app.getByRole("heading", { name: heading })).toBeVisible();
    await expect(app.getByText(message)).toBeVisible();
    await expect(app.getByText(expected)).toBeVisible();
    // Framed, it drops its own header, sits at the left, and points to the
    // rest of the suite, which stays usable.
    await expect(app.getByText("Pock / Status")).toBeHidden();
    await expect(app.locator("html")).toHaveClass(/framed/);
    await expect(app.getByText(rest)).toBeVisible();
    await expect(apps(page)).toBeVisible();
    // Where every App's pages start in the frame: 1.5rem from its top and left.
    const frame = await page.locator("iframe").boundingBox();
    const title = await app
      .getByRole("heading", { name: heading })
      .boundingBox();
    expect(Math.round(title!.y - frame!.y)).toBe(24);
    expect(Math.round(title!.x - frame!.x)).toBe(24);
  });

  test("shows the maintenance page at its Own URL, with 503 and Retry-After, before any sign-in", async ({
    page,
  }) => {
    const response = await page.goto(`${maintenanceUrls.worker}/workers`);

    expect(response?.status()).toBe(503);
    expect(Number(response?.headers()["retry-after"])).toBeGreaterThan(0);
    await expect(page).toHaveURL(`${maintenanceUrls.worker}/workers`);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByText(message)).toBeVisible();
    // No Bridge: the page is the App's own, with its own header, centred.
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page.getByRole("banner")).toHaveText("Pock / Status");
    await expect(page.locator("html")).not.toHaveClass(/framed/);
    await expect(page.getByText(rest)).toBeHidden();
  });

  test("answers the page's check with 503", async ({ page }) => {
    const response = await page.request.head(
      `${maintenanceUrls.worker}/workers`,
    );

    expect(response.status()).toBe(503);
  });

  test("shuts its sign-in too", async ({ page }) => {
    const response = await page.request.get(
      `${maintenanceUrls.worker}/auth/login?returnTo=%2F`,
      { maxRedirects: 0 },
    );

    expect(response.status()).toBe(503);
  });

  test("shows the maintenance page in Isolation", async ({ page }) => {
    const response = await page.goto(`${maintenanceUrls.isolatedWorker}/`);

    expect(response?.status()).toBe(503);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByText(expected)).toBeVisible();
    await expect(page.getByRole("banner")).toHaveText("Pock / Status");
  });
});

test.describe("an App back from Maintenance", () => {
  // The Worker that isn't under Maintenance, serving its Own URL the page
  // once, as it did while it was: the page's check then finds it back, its
  // answer a redirect to sign in, and opens it.
  test("opens at its Own URL once the page's check finds it back, through sign-in", async ({
    page,
  }) => {
    const ownUrl = `${urls.worker}/workers`;
    const shut = await page.request.get(`${maintenanceUrls.worker}/workers`);
    const body = await shut.text();
    let served = false;
    await page.route(ownUrl, async (route) => {
      if (served || route.request().method() !== "GET") {
        return route.fallback();
      }
      served = true;
      await route.fulfill({ status: 503, contentType: "text/html", body });
    });
    await page.clock.install();
    await page.goto(ownUrl);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();

    await page.clock.fastForward(60_000);

    await expect(apps(bridged(page).core)).toBeVisible();
    await expect(page).toHaveURL(ownUrl);
    await expect(page.getByRole("heading", { name: heading })).toHaveCount(0);
  });
});

test.describe("an App under Maintenance, without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("shows when it's expected back in UTC", async ({ page }) => {
    await page.goto(`${maintenanceUrls.worker}/workers`);

    await expect(
      page.getByText("Expected back 1 Jan 2099, 12:00 UTC"),
    ).toBeVisible();
  });
});

test.describe("the whole suite under Maintenance", () => {
  test("has the Shell show the maintenance page itself, framing nothing", async ({
    page,
  }) => {
    await signInToShell(page);

    const response = await page.goto(`${maintenanceUrls.suiteShell}/worker`);

    expect(response?.status()).toBe(503);
    expect(response?.headers()["retry-after"]).toBeUndefined();
    await expect(
      page.getByRole("heading", { name: "Pock is under Maintenance" }),
    ).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(apps(page)).toHaveCount(0);
    await expect(page.getByRole("banner")).toHaveText("Pock / Status");
    await expect(page.getByRole("list", { name: "Apps" })).toContainText(
      "WorkerUnder Maintenance",
    );
  });
});

test.describe("the whole suite's Planned Maintenance", () => {
  // The Shell framing the Worker has the suite's announced too, for 18:00
  // to 20:00 UTC, which is 03:00 to 05:00 the next day in Tokyo.
  test("has the Shell show its banner above the frame, shutting nothing", async ({
    page,
  }) => {
    await signInToShell(page);
    await page.goto(`${maintenanceUrls.shell}/home`);

    const banner = page.getByText(
      /^Pock will be under Maintenance from 2 Jan 2099, 03:00 \(in \d+ days\) until 2 Jan 2099, 05:00\. Upgrading Aurora\.$/,
    );
    await expect(banner).toBeVisible();
    await expect(apps(page)).toBeVisible();
    // Above the frame.
    const frame = await page.locator("iframe").boundingBox();
    const line = await banner.boundingBox();
    expect(line!.y + line!.height).toBeLessThanOrEqual(frame!.y + 1);
  });
});

test.describe("an App's Planned Maintenance", () => {
  // The Shell framing the Worker has Account's announced, from 09:00 UTC,
  // which is 18:00 in Tokyo, with no until; and the suite's.
  const account =
    /^Account will be under Maintenance from 1 Jan 2099, 18:00 \(in \d+ days\)\. Moving Accounts to a new database\.$/;
  const suite = /^Pock will be under Maintenance from /;

  test("has the Shell show its banner beside the suite's above the frame, and mark it in the navigation, until another App is shown", async ({
    page,
  }) => {
    await signInToShell(page);
    await page.goto(`${maintenanceUrls.shell}/home`);
    await expect(page.getByText(suite)).toBeVisible();
    await expect(page.getByText(account)).toHaveCount(0);

    await apps(page)
      .getByRole("link", { name: "Account (Maintenance planned)" })
      .click();

    await expect(page).toHaveURL(`${maintenanceUrls.shell}/account`);
    const banner = page.getByText(account);
    await expect(banner).toBeVisible();
    await expect(page.getByText(suite)).toBeVisible();
    // Shutting nothing: Account is framed and serving.
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Account" }),
    ).toBeVisible();
    const frame = await page.locator("iframe").boundingBox();
    const line = await banner.boundingBox();
    expect(line!.y + line!.height).toBeLessThanOrEqual(frame!.y + 1);

    await apps(page).getByRole("link", { name: "Home", exact: true }).click();

    await expect(page).toHaveURL(`${maintenanceUrls.shell}/home`);
    await expect(page.getByText(account)).toHaveCount(0);
    await expect(page.getByText(suite)).toBeVisible();
  });

  test("has the Bridged Shell show its banner at its Own URL", async ({
    page,
  }) => {
    await signInToShell(page);
    await page.goto(`${maintenanceUrls.account}/`);

    const { core, app } = bridged(page);
    await expect(
      app.getByRole("heading", { level: 1, name: "Account" }),
    ).toBeVisible();
    await expect(core.getByText(account)).toBeVisible();
    await expect(core.getByText(suite)).toBeVisible();
    await expect(
      apps(core).getByRole("link", { name: "Account (Maintenance planned)" }),
    ).toBeVisible();
  });

  test("shows its own and the suite's banner itself in Isolation, above the page", async ({
    page,
  }) => {
    await page.goto(`${maintenanceUrls.isolatedAccount}/`);

    const heading = page.getByRole("heading", { level: 1, name: "Account" });
    await expect(heading).toBeVisible();
    await expect(page.getByText(suite)).toBeVisible();
    const own = page.getByText(account);
    await expect(own).toBeVisible();
    const line = await own.boundingBox();
    expect(line!.y + line!.height).toBeLessThanOrEqual(
      (await heading.boundingBox())!.y,
    );
  });
});

test.describe("Planned Maintenance announced while the Shell is open", () => {
  // The Shell polls `/planned-maintenance` every 5 minutes and when its
  // tab is shown again. `POC_MAINTENANCE` is fixed for the server, so the
  // poll's real answer, through sign-in, has Home's announcement added on
  // its way to the page, as if an operator had just run `announce`.
  const home = /^Home will be under Maintenance from /;
  const suite = /^Pock will be under Maintenance from /;
  // In Tokyo's time only once the Shell has hydrated, and so is polling: its
  // server draws the moment in UTC, hidden and unlabelled.
  const suiteHydrated =
    /^Pock will be under Maintenance from 2 Jan 2099, 03:00 /;
  const homeAnnouncement = { at: "2099-01-01T12:00:00Z" };

  /**
   * Adds Home's announcement to each answer of the poll, once `announced`
   * says so, and fails the poll with `failWith`'s status once that's set.
   */
  async function routePoll(page: Page) {
    const state: { announced: boolean; failWith?: number; polls: number } = {
      announced: false,
      polls: 0,
    };
    await page.context().route("**/planned-maintenance", async (route) => {
      state.polls += 1;
      if (state.failWith)
        return route.fulfill({ status: state.failWith, body: "" });
      const response = await route.fetch();
      const body = (await response.json()) as {
        planned: { apps: Record<string, unknown> };
      };
      if (state.announced) body.planned.apps.home = homeAnnouncement;
      await route.fulfill({ response, json: body });
    });
    return state;
  }

  test("has the Shell show a new announcement's banner and mark at the next poll, and keep them when a poll fails", async ({
    page,
  }) => {
    await signInToShell(page);
    const poll = await routePoll(page);
    await page.clock.install();
    await page.goto(`${maintenanceUrls.shell}/home`);
    await expect(page.getByText(suiteHydrated)).toBeVisible();
    await expect(page.getByText(home)).toHaveCount(0);

    poll.announced = true;
    await page.clock.fastForward("05:00");

    await expect(page.getByText(home)).toBeVisible();
    await expect(page.getByText(suite)).toBeVisible();
    await expect(
      apps(page).getByRole("link", { name: "Home (Maintenance planned)" }),
    ).toBeVisible();

    poll.failWith = 503;
    await page.clock.fastForward("05:00");

    await expect.poll(() => poll.polls).toBe(2);
    await expect(page.getByText(home)).toBeVisible();
    await expect(
      apps(page).getByRole("link", { name: "Home (Maintenance planned)" }),
    ).toBeVisible();
  });

  test("has the Bridged Shell poll when its tab is shown again", async ({
    page,
  }) => {
    await signInToShell(page);
    const poll = await routePoll(page);
    await page.goto(`${maintenanceUrls.account}/`);
    const { core, app } = bridged(page);
    await expect(
      app.getByRole("heading", { level: 1, name: "Account" }),
    ).toBeVisible();
    await expect(core.getByText(suiteHydrated)).toBeVisible();

    poll.announced = true;
    // Shown again: the tab is visible, as a headless one always is. Again
    // until it shows, since the root loader can run again just after
    // hydration, and its answer, without Home's announcement, replaces the
    // poll's.
    const mark = apps(core).getByRole("link", {
      name: "Home (Maintenance planned)",
    });
    await expect(async () => {
      await core
        .locator("body")
        .evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await expect(mark).toBeVisible({ timeout: 2000 });
    }).toPass();
  });
});
