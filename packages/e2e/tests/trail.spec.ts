import { urls } from "../playwright.config";
import { users } from "../stub/config.ts";
import { appIn, apps, bridged } from "./frames";
import { expect, signInAtStub, test } from "./test";
import { seededWorker } from "./workers";

// Trails end to end (ADR 0037): the Shell records a Page view from each
// Location report, beacons them to its own server on `pagehide`, which puts
// them on the stub's Bus for Service's subscriber to keep. An Administrator
// reads them on the Session's Trail, from a context of their own, since
// reading a Trail records Page views into the reader's.

/** How long a Page view may take to reach the Trail. */
const delivery = { timeout: 10_000 };

test("a Page view in one Session shows on its Trail to an Administrator", async ({
  page,
  browser,
}) => {
  const bobs = await browser.newContext();
  const sid = await signInAtStub(bobs, "bob");
  const bobsPage = await bobs.newPage();
  await bobsPage.goto(`${urls.shell}/worker/workers/new`);
  await expect(
    appIn(bobsPage).getByRole("heading", { name: "New worker" }),
  ).toBeVisible();
  // Leaving fires `pagehide`, which sends the Page views waiting.
  await bobsPage.goto("about:blank");
  await bobs.close();

  // `page` is alice's, an Administrator's.
  const trail = appIn(page);
  const row = trail.getByRole("row").filter({ hasText: "/workers/new" });
  await expect(async () => {
    await page.goto(`${urls.shell}/service/trails/${sid}`);
    await expect(row).toBeVisible({ timeout: 1_000 });
  }).toPass(delivery);
  await expect(row.getByRole("cell")).toHaveText([
    /.+/,
    "Worker",
    "Opened",
    "New worker",
    "/workers/new",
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
});

test("an arrival through an Own URL and the Bridge shows on its Trail as bridge", async ({
  page,
  browser,
}) => {
  const bobs = await browser.newContext();
  const sid = await signInAtStub(bobs, "bob");
  const bobsPage = await bobs.newPage();
  await bobsPage.goto(`${urls.worker}/workers/${seededWorker.id}`);
  await expect(
    bridged(bobsPage).app.getByRole("heading", { name: seededWorker.name }),
  ).toBeVisible();
  // Leaving fires `pagehide` in the Bridged Shell too.
  await bobsPage.goto("about:blank");
  await bobs.close();

  const trail = appIn(page);
  const row = trail
    .getByRole("row")
    .filter({ hasText: `/workers/${seededWorker.id}` });
  await expect(async () => {
    await page.goto(`${urls.shell}/service/trails/${sid}`);
    await expect(row).toBeVisible({ timeout: 1_000 });
  }).toPass(delivery);
  await expect(row.getByRole("cell")).toHaveText([
    /.+/,
    "Worker",
    "Own URL",
    seededWorker.name,
    `/workers/${seededWorker.id}`,
  ]);
});

test("a Session's Page views show on its Trail in order, each Page view with its App, how the User got there and its final title", async ({
  page,
  browser,
}) => {
  const bobs = await browser.newContext();
  const sid = await signInAtStub(bobs, "bob");
  const bobsPage = await bobs.newPage();
  // Opened at a typed URL, then a link inside the Worker App, then the
  // Shell's own navigation to another App.
  await bobsPage.goto(`${urls.shell}/worker`);
  await appIn(bobsPage).getByRole("link", { name: seededWorker.name }).click();
  await expect(bobsPage).toHaveTitle(seededWorker.name);
  await apps(bobsPage).getByRole("link", { name: "Account" }).click();
  await expect(
    appIn(bobsPage).getByRole("heading", { name: "Accounts" }),
  ).toBeVisible();
  await bobsPage.goto("about:blank");
  await bobs.close();

  const trail = appIn(page);
  const rows = trail.getByRole("row").filter({ has: trail.getByRole("cell") });
  await expect(async () => {
    await page.goto(`${urls.shell}/service/trails/${sid}`);
    await expect(rows).toHaveCount(3, { timeout: 1_000 });
  }).toPass(delivery);
  const shown = [
    ["Worker", "Opened", "Workers", "/"],
    ["Worker", "In App", seededWorker.name, `/workers/${seededWorker.id}`],
    ["Account", "Navigation", "Accounts", "/"],
  ];
  for (const [index, cells] of shown.entries()) {
    await expect(rows.nth(index).getByRole("cell")).toHaveText([
      /.+/,
      ...cells,
    ]);
  }
});

test("an Administrator finds a signed-out Session by searching for its User, and opens its Trail", async ({
  page,
  browser,
}) => {
  const bobs = await browser.newContext();
  const sid = await signInAtStub(bobs, "bob");
  const bobsPage = await bobs.newPage();
  await bobsPage.goto(`${urls.shell}/worker/workers/new`);
  await expect(
    appIn(bobsPage).getByRole("heading", { name: "New worker" }),
  ).toBeVisible();
  await bobsPage.goto("about:blank");
  // Signing out as the User menu does, once the Page view has gone: from
  // the Shell's page, `pagehide` would come only after the Session ended.
  const signedOut = await bobs.request.post(`${urls.shell}/auth/logout`, {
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
    service.getByRole("row").filter({ hasText: "/workers/new" }),
  ).toBeVisible();
});
