import { urls } from "../playwright.config";
import { devPayrollUrl } from "../../../infra/unmigrated.ts";
import { users } from "../stub/config.ts";
import { appIn, apps } from "./frames";
import { expect, signInAtStub, test } from "./test";
import { delivery } from "./timeouts.ts";

// Trails end to end (ADR 0037): the Shell records a Page view from each
// Location report, beacons them to its own server on `pagehide`, which puts
// them on the stub's Bus for Service's subscriber to keep. An Administrator
// reads them on the Session's Trail, from a context of their own, since
// reading a Trail records Page views into the reader's. bob, who records,
// Owns nothing, so FGA lets him see only Home, the Inbox and Settings (ADR
// 0036): his Page views are Settings'.

test("a Page view in one Session shows on its Trail to an Administrator", async ({
  page,
  browser,
}) => {
  const bobs = await browser.newContext();
  const sid = await signInAtStub(bobs, "bob");
  const bobsPage = await bobs.newPage();
  // Settings' `/` opens on `/info`, which the Shell's address shows only
  // once the Shell has heard the App's Location report, and so recorded its
  // Page view: the App's heading can show before either has hydrated.
  await bobsPage.goto(`${urls.shell}/settings`);
  await expect(bobsPage).toHaveURL(`${urls.shell}/settings/info`);
  // Leaving fires `pagehide`, which sends the Page views waiting.
  await bobsPage.goto("about:blank");

  // `page` is alice's, an Administrator's.
  const trail = appIn(page);
  const row = trail.getByRole("row").filter({ hasText: "/info" });
  await expect(async () => {
    await page.goto(`${urls.shell}/service/trails/${sid}`);
    await expect(row).toBeVisible({ timeout: 1_000 });
  }).toPass(delivery);
  await expect(row.getByRole("cell")).toHaveText([
    /.+/,
    "Settings",
    "Opened",
    "Settings",
    "/info",
  ]);
  // Named through Service's own `ServiceManagement`, which the fake
  // Management API gives a token with only `read:users`, and still live.
  const header = trail.getByRole("region", { name: "Session" });
  await expect(
    header.getByRole("heading", { name: users.bob.name }),
  ).toBeVisible();
  await expect(header.getByText(sid)).toBeVisible();
  await expect(header).toContainText("Live");
  await expect(trail.getByRole("columnheader")).toHaveText([
    "Time (UTC)",
    "Tab 1",
  ]);
  // Closed only now: closing at once could cancel the beacon in flight.
  await bobs.close();
});

test("an arrival through an Own URL and the Bridge shows on its Trail as bridge", async ({
  page,
  browser,
}) => {
  const bobs = await browser.newContext();
  const sid = await signInAtStub(bobs, "bob");
  const bobsPage = await bobs.newPage();
  // The Own URL shows `/info` only once the Bridged Shell has heard the
  // App's Location report, recorded it, and passed it on to the Bridge.
  await bobsPage.goto(`${urls.settings}/`);
  await expect(bobsPage).toHaveURL(`${urls.settings}/info`);
  // Leaving fires `pagehide` in the Bridged Shell too.
  await bobsPage.goto("about:blank");

  const trail = appIn(page);
  const row = trail.getByRole("row").filter({ hasText: "/info" });
  await expect(async () => {
    await page.goto(`${urls.shell}/service/trails/${sid}`);
    await expect(row).toBeVisible({ timeout: 1_000 });
  }).toPass(delivery);
  await expect(row.getByRole("cell")).toHaveText([
    /.+/,
    "Settings",
    "Own URL",
    "Settings",
    "/info",
  ]);
  // Closed only now: closing at once could cancel the beacon in flight.
  await bobs.close();
});

test("a Session's Page views show on its Trail in order, each Page view with its App, how the User got there and its final title", async ({
  page,
  browser,
}) => {
  const bobs = await browser.newContext();
  const sid = await signInAtStub(bobs, "bob");
  const bobsPage = await bobs.newPage();
  // Opened at a typed URL, then a link inside Settings, then the Shell's
  // own navigation to another App.
  await bobsPage.goto(`${urls.shell}/settings/info`);
  await expect(
    appIn(bobsPage).getByRole("heading", { name: "My Information" }),
  ).toBeVisible();
  await appIn(bobsPage)
    .getByRole("navigation", { name: "Sections" })
    .getByRole("link", { name: "Password" })
    .click();
  await expect(
    appIn(bobsPage).getByRole("heading", { name: "Password" }),
  ).toBeVisible();
  await apps(bobsPage).getByRole("link", { name: "Home" }).click();
  await expect(
    appIn(bobsPage).getByRole("heading", { name: "Home" }),
  ).toBeVisible();
  await bobsPage.goto("about:blank");

  const trail = appIn(page);
  const rows = trail.getByRole("row").filter({ has: trail.getByRole("cell") });
  await expect(async () => {
    await page.goto(`${urls.shell}/service/trails/${sid}`);
    await expect(rows).toHaveCount(3, { timeout: 1_000 });
  }).toPass(delivery);
  const shown = [
    ["Settings", "Opened", "Settings", "/info"],
    ["Settings", "In App", "Settings", "/password"],
    ["Home", "Navigation", "Home", "/"],
  ];
  for (const [index, cells] of shown.entries()) {
    await expect(rows.nth(index).getByRole("cell")).toHaveText([
      /.+/,
      ...cells,
    ]);
  }
  // Closed only now: closing at once could cancel the beacon in flight.
  await bobs.close();
});

test("an Administrator finds a signed-out Session by searching for its User, and opens its Trail", async ({
  page,
  browser,
}) => {
  const bobs = await browser.newContext();
  const sid = await signInAtStub(bobs, "bob");
  const bobsPage = await bobs.newPage();
  await bobsPage.goto(`${urls.shell}/settings/password`);
  await expect(
    appIn(bobsPage).getByRole("heading", { name: "Password" }),
  ).toBeVisible();
  await bobsPage.goto("about:blank");
  // Signing out as the User menu does, once the Page view has gone: from
  // the Shell's page, `pagehide` would come only after the Session ended.
  // It sends the `Origin` a browser would, without which it's refused.
  const signedOut = await bobs.request.post(`${urls.shell}/auth/logout`, {
    headers: { Origin: new URL(urls.shell).origin },
    maxRedirects: 0,
  });
  expect(signedOut.status()).toBe(302);
  await bobs.close();

  // alice searches for bob by his surname, which goes through the
  // Management API's search. ("bob" itself is his `sub` in e2e, which would
  // go straight to his Sessions without a search.)
  const service = appIn(page);
  const listed = service.locator(`a[href*="${sid}"]`);
  await expect(async () => {
    await page.goto(`${urls.shell}/service/trails`);
    const search = service.getByRole("searchbox", { name: "Search Users" });
    await search.fill("Okafor");
    await search.press("Enter");
    await expect(listed).toContainText("Signed out", { timeout: 1_000 });
  }).toPass(delivery);
  await expect(
    service.getByRole("region", { name: users.bob.name }).locator(listed),
  ).toContainText("1 Page view");

  await listed.click();

  const header = service.getByRole("region", { name: "Session" });
  await expect(header.getByText(sid)).toBeVisible();
  await expect(header).toContainText("Signed out");
  await expect(
    service.getByRole("row").filter({ hasText: "/password" }),
  ).toBeVisible();
});

// Leaving the Shell for Payroll, an Unmigrated Application (ADR 0041), is a
// Page view with Payroll's slug and address. tom owns an Account, so he sees
// Payroll. The suite doesn't follow the link, and Payroll needn't be
// running: the navigation to it is aborted, so tom stays in the Shell.
test("leaving the Shell for Payroll shows on the Trail as leaving the Shell, with Payroll's address", async ({
  page,
  browser,
}) => {
  const toms = await browser.newContext();
  const sid = await signInAtStub(toms, "tom");
  const tomsPage = await toms.newPage();
  await tomsPage.route(`${devPayrollUrl}/**`, (route) =>
    route.abort("aborted"),
  );
  await tomsPage.goto(`${urls.shell}/home`);
  await expect(
    appIn(tomsPage).getByRole("heading", { name: "Home" }),
  ).toBeVisible();

  const leaving = tomsPage.waitForRequest((request) =>
    request.url().startsWith(devPayrollUrl),
  );
  await apps(tomsPage).getByRole("link", { name: "Payroll" }).click();
  await leaving;
  // Leaving fires `pagehide`, which sends the Page views waiting.
  await tomsPage.goto("about:blank");

  // `page` is alice's, an Administrator's.
  const trail = appIn(page);
  const row = trail.getByRole("row").filter({ hasText: devPayrollUrl });
  await expect(async () => {
    await page.goto(`${urls.shell}/service/trails/${sid}`);
    await expect(row).toBeVisible({ timeout: 1_000 });
  }).toPass(delivery);
  await expect(row.getByRole("cell")).toHaveText([
    /.+/,
    "Payroll left the Shell",
    "Navigation",
    "Payroll",
    devPayrollUrl,
  ]);
  await toms.close();
});
