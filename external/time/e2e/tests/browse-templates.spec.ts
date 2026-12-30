import { timeUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

// Browsing Country and Region templates (ADR 0120) as alice, the
// Administrator: from the list of Policies to the table, to Colorado's and
// on to setting its Policy up, which it leaves without adding anything. Then what only a
// browser lays out: where the table is scrolled to, and both pages on a
// phone.

const table = `${timeUrl}/policies/templates`;

test("goes from the Policies to a template, back to the table where it was, and on to setting its Policy up", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${timeUrl}/policies`);
  await page.getByRole("link", { name: "Browse templates" }).click();
  await expect(page).toHaveURL(table);

  const rows = page.getByRole("table", { name: "Templates" });
  const usa = rows.getByRole("row", { name: /^United States/ });
  await usa.getByRole("button", { name: /with law of their own/ }).click();
  await expect(page).toHaveURL(`${table}?open=US`);
  const colorado = rows.getByRole("link", { name: "Colorado" });
  await colorado.scrollIntoViewIfNeeded();
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(scrolled).toBeGreaterThan(800);
  await colorado.click();

  await expect(
    page.getByRole("heading", { name: "Colorado template" }),
  ).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.getByRole("link", { name: "Templates", exact: true }).click();
  await expect(colorado).toBeInViewport();
  expect(
    Math.abs((await page.evaluate(() => window.scrollY)) - scrolled),
  ).toBeLessThan(5);

  await colorado.click();
  await page.getByRole("link", { name: "Add Policy" }).click();
  await expect(
    page.getByRole("heading", { name: "Set up the Colorado Policy" }),
  ).toBeVisible();
  await expect(
    page.getByRole("radio", { name: /^Colorado’s template/ }),
  ).toBeChecked();
  // What the template sets isn't added, so the browser's Back warns first.
  await page.goBack();
  await expect(page.getByRole("alertdialog")).toContainText(
    "Leave without adding",
  );
  await page.getByRole("button", { name: "Leave", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Colorado template" }),
  ).toBeVisible();
});

test("shows both pages on a phone, only the table scrolling sideways", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const over = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
  await open(page, `${table}?open=US`);
  const rows = page.getByRole("table", { name: "Templates" });
  await expect(rows).toBeVisible();
  expect(await over()).toBe(0);
  expect(
    await rows.evaluate(
      ({ parentElement }) =>
        parentElement!.scrollWidth - parentElement!.clientWidth,
    ),
  ).toBeGreaterThan(0);

  for (const at of ["JP", "US/regions/US-CA"]) {
    await open(page, `${table}/${at}`);
    const sets = page.getByRole("table", { name: /template sets$/ });
    await sets.getByRole("button", { name: /^All/ }).first().click();
    expect(await over()).toBe(0);
  }
  // Its Country's column folds into its own.
  await expect(
    page.getByText("Replaces the United States’ 60 days in any 12 months"),
  ).toBeVisible();
});
