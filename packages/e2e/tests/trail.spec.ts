import { urls } from "../playwright.config";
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
    "open",
    "New worker",
    "/workers/new",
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
    "bridge",
    seededWorker.name,
    `/workers/${seededWorker.id}`,
  ]);
});

test("a journey shows on its Trail in order, each Page view with its App, how the User got there and its final title", async ({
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
    ["Worker", "open", "Workers", "/"],
    ["Worker", "app", seededWorker.name, `/workers/${seededWorker.id}`],
    ["Account", "navigation", "Accounts", "/"],
  ];
  for (const [index, cells] of shown.entries()) {
    await expect(rows.nth(index).getByRole("cell")).toHaveText([
      /.+/,
      ...cells,
    ]);
  }
});
