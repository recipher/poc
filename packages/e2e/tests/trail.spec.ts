import { urls } from "../playwright.config";
import { appIn } from "./frames";
import { expect, signInAtStub, test } from "./test";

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
