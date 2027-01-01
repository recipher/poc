import { urls } from "../playwright.config";
import { appIn } from "./frames";
import { expect, test } from "./test";

// The App header's heading takes the status page heading's type and inset
// (ADR 0096), so Worker's loaded heading sits where its Not found page puts
// its own: the pixel promise jsdom can't check.
test("Worker's heading sits where its Not found page puts its own", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const app = appIn(page);
  const heading = app.getByRole("heading", { level: 1, name: "Worker" });

  await page.goto(`${urls.shell}/worker`);
  await expect(app.getByRole("region", { name: "Workers" })).toBeVisible();
  const loaded = (await heading.boundingBox())!;

  await page.goto(`${urls.shell}/worker/no-such-page`);
  await expect(app.getByText("Not found")).toBeVisible();
  const missing = (await heading.boundingBox())!;
  // The status page's heading runs on to its pill; its name is the loaded
  // heading's text.
  const name = (await heading.locator("span").first().boundingBox())!;

  expect(missing.x).toBeCloseTo(loaded.x, 0);
  expect(missing.y).toBeCloseTo(loaded.y, 0);
  expect(missing.height).toBeCloseTo(loaded.height, 0);
  expect(name.width).toBeCloseTo(loaded.width, 0);
});

// The App header's heading and action take a list column's width, padding
// and divider (`w-list-column`, `pr-6` and a transparent `border-r`; ADR
// 0096's App header), so its action's right edge sits exactly above the
// Filter button's, which ends the row of the list's search: the pixel
// promise jsdom can't check.
test("Worker's Add Worker ends where its list's Filter button does", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const app = appIn(page);

  await page.goto(`${urls.shell}/worker`);
  const list = app.getByRole("region", { name: "Workers" });
  await expect(list).toBeVisible();
  const add = (await app
    .getByRole("link", { name: "Add Worker" })
    .boundingBox())!;
  const filter = (await list
    .getByRole("button", { name: /^Filter/ })
    .boundingBox())!;

  expect(add.x + add.width).toBeCloseTo(filter.x + filter.width, 0);
});
