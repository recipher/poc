import { entitiesUrl, stubUrl, users } from "../config.ts";
import { may } from "../fga-check.ts";
import { expect, open, rowsIn, test } from "../test.ts";

// A Payroll provider's member sees what it runs, read-only, from when an
// Administrator adds them until one removes them (ADR 0110): nora, of
// Northgate Payroll Services, by the tuples Entities writes itself.

const northgate = "01KJ4M8Z2B3W5Q6R7T8V9PP003";
/** Recipher Ltd's two Pay groups: Northgate runs only the first. */
const weeklyHourly = "01KJ4M8Z2B3W5Q6R7T8V9PG002";
const monthlySalaried = "01KJ4M8Z2B3W5Q6R7T8V9PG001";
const acmeLtd = "01KJNQKN5K5CZ3Z8HHS8STQ9GN";
const brightsideInc = "01KJK1WYRTYSDK9DYGNKH26GH0";

test("a Payroll provider's member sees only what it runs, from being added until they're removed", async ({
  page,
  browser,
}) => {
  // It waits for the local OpenFGA's 10 s check cache.
  test.setTimeout(90_000);
  await open(page, `${entitiesUrl}/providers/${northgate}/members`);
  const domain = page.getByRole("form", { name: "Add an email domain" });
  await domain.getByLabel("Add an email domain").fill("northgate.test");
  await domain.getByRole("button", { name: "Add domain" }).click();
  await expect(page.getByText("Added northgate.test")).toBeVisible();
  const add = page.getByRole("form", { name: "Add a member" });
  await add.getByLabel("Add a member").fill(users.nora.email);
  await add.getByRole("button", { name: "Add member" }).click();
  const members = page.getByRole("list", { name: "Members" });
  await expect(members.getByText(users.nora.email)).toBeVisible();

  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const session = await context.request.post(`${stubUrl}/__test/session`, {
    data: { user: "nora" },
  });
  expect(session.ok()).toBe(true);
  const noras = await context.newPage();
  const notPermitted = noras.getByRole("heading", { name: "Not permitted" });

  await open(noras, `${entitiesUrl}/entities`);
  await expect(
    noras.getByRole("navigation", { name: "Sections" }).getByRole("link"),
  ).toHaveText(["Legal Entities", "Schedules"]);
  const rows = rowsIn(noras, "Legal Entities");
  await expect(rows.filter({ hasText: /^Acme Construction Ltd/ })).toHaveCount(
    1,
  );
  await expect(rows.filter({ hasText: /^Recipher Ltd/ })).toHaveCount(1);
  await expect(rows.filter({ hasText: /Brightside/ })).toHaveCount(0);

  // An Internal Legal Entity another provider runs, but for one Pay group.
  await rows.filter({ hasText: /^Recipher Ltd/ }).click();
  const payGroups = noras.getByRole("list", { name: "Pay groups" });
  await expect(payGroups.locator("[data-pay-group-name]")).toHaveText([
    "Weekly hourly",
  ]);
  await expect(noras.getByText("Recipher Payroll")).toHaveCount(0);

  await open(noras, `${entitiesUrl}/schedules/${weeklyHourly}`);
  await expect(noras.getByRole("table", { name: "Schedules" })).toBeVisible();
  for (const path of [
    `/schedules/${monthlySalaried}`,
    `/entities/${acmeLtd}/workers`,
    `/entities/${acmeLtd}/changes`,
    `/entities/${brightsideInc}`,
    `/providers/${northgate}`,
    `/providers/${northgate}/overseas-basis`,
    `/providers/${northgate}/changes`,
    "/milestones",
    "/teams",
  ]) {
    await noras.goto(`${entitiesUrl}${path}`);
    await expect(notPermitted).toBeVisible();
  }

  // Removed, she's nothing to FGA at once, and is refused Entities itself
  // once its Checks catch up: a read's "yes" can be 10 s old here (ADR 0036).
  await page
    .getByRole("button", { name: `Remove ${users.nora.email}` })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove" })
    .click();
  // The dialog hides the list and closes before the write is done.
  await expect(page.getByText(`Removed ${users.nora.email}`)).toBeVisible();
  await expect(members.getByText(users.nora.email)).toHaveCount(0);
  expect(await may(users.nora.email, "can_view", "app:entities")).toBe(false);
  expect(
    await may(
      users.nora.email,
      "can_view_legal_entities",
      `payroll_provider:${northgate}`,
    ),
  ).toBe(false);
  await expect(async () => {
    await noras.goto(`${entitiesUrl}/entities/${acmeLtd}`);
    await expect(notPermitted).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await context.close();
});
