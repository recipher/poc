import { entitiesUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

/** Next year, whose Country-years the seeded Copy holds for GB and IE. */
const nextYear = new Date().getUTCFullYear() + 1;

/** A day of next year as the grid shows it, `Wed 17 Mar`. */
const dayOf = (month: number, day: number) =>
  new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  })
    .format(new Date(Date.UTC(nextYear, month - 1, day)))
    .replace(",", "");

test("an Administrator adds an Operations team, gives it a Legal Entity and a Milestone, and the Schedule moves that Milestone off the team's Holiday", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });

  // 1. A team in Ireland, which keeps Saint Patrick's Day, as GB doesn't.
  await open(page, `${entitiesUrl}/settings`);
  await page.getByRole("link", { name: "Add", exact: true }).click();
  const team = page.getByRole("form", { name: "Add an operations team" });
  await team.getByLabel("Name").fill("Dublin Journey Payroll Team");
  await team.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: "Ireland" }).click();
  await team.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByText("Added Dublin Journey Payroll Team"),
  ).toBeVisible();

  // 2. A Monthly Milestone set whose Team sign-off, the team's, is two weeks
  // before the Pay date: on Saint Patrick's Day, for a Pay date of 31 Mar.
  await open(
    page,
    `${entitiesUrl}/milestones/new?frequency=monthly&kind=internal`,
  );
  const set = page.getByRole("region", { name: "Selected milestone set" });
  await set
    .getByRole("group", { name: "Milestone set" })
    .getByLabel("Name")
    .fill("Monthly with Dublin sign-off");
  await set
    .getByRole("button", { name: "Add milestone before the pay date" })
    .click();
  const signOff = set
    .getByRole("list", { name: "Milestones" })
    .getByRole("listitem")
    .first();
  await signOff.getByLabel("Name").fill("Team sign-off");
  await signOff.getByLabel("Days").fill("14");
  await signOff.getByRole("checkbox", { name: "Operations team" }).check();
  await set.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByText("Added Monthly with Dublin sign-off"),
  ).toBeVisible();

  // 3. A Legal Entity in GB the team operates, its Monthly paid on the last
  // day of the period, following that set.
  await open(page, `${entitiesUrl}/entities/new?belongs-to=internal`);
  const entity = page.getByRole("region", { name: "Selected legal entity" });
  await entity.getByLabel("Legal name").fill("Operations Journey Ltd");
  await entity.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: "United Kingdom" }).click();
  await entity
    .getByRole("combobox", { name: "Payroll provider" })
    .first()
    .click();
  await page
    .getByRole("option", { name: /Northgate Payroll Services/ })
    .click();
  await entity.getByRole("combobox", { name: "Operations team" }).click();
  await page
    .getByRole("option", { name: "Dublin Journey Payroll Team" })
    .click();
  const payGroup = entity.getByRole("group", { name: "First pay group" });
  await payGroup.getByRole("combobox", { name: "Pay frequency" }).click();
  await page.getByRole("option", { name: "Monthly", exact: true }).click();
  await payGroup.getByRole("combobox", { name: "Pay date rule" }).click();
  await page
    .getByRole("option", { name: "On the last day of the period" })
    .click();
  await payGroup.getByRole("combobox", { name: "Milestone set" }).click();
  await page
    .getByRole("option", { name: "Monthly with Dublin sign-off" })
    .click();
  await entity.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Added Operations Journey Ltd")).toBeVisible();

  // 4. Next year's Schedules, generated.
  await open(page, `${entitiesUrl}/schedules?q=Operations%20Journey%20Ltd`);
  await page.getByRole("link", { name: "Monthly", exact: true }).click();
  await page.getByRole("link", { name: "Generate", exact: true }).click();
  await page
    .getByRole("group", { name: "Whole year" })
    .getByRole("button", { name: String(nextYear) })
    .click();
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page).toHaveURL(/\/generations\/[0-9A-Z]{26}\?/);
  await page
    .getByRole("region", { name: "Result" })
    .getByRole("link", { name: "See them in the grid" })
    .click();

  // March's Team sign-off moved off Saint Patrick's Day, to the working day
  // before it, away from the Pay date, its tooltip naming the team. In the
  // years the seed holds, 2027 and 2028, 17 Mar is a Wednesday or a Friday.
  const grid = page.getByRole("table", { name: "Schedules" });
  await expect(
    grid.getByRole("columnheader", { name: "Team sign-off" }),
  ).toBeVisible();
  const column = await grid
    .getByRole("columnheader")
    .allInnerTexts()
    .then((headings) => headings.indexOf("Team sign-off"));
  const march = grid.getByRole("row").filter({
    has: page.locator("[data-pay-period]", { hasText: `Mar ${nextYear}` }),
  });
  const moved = march.locator("td").nth(column);
  const stPatricks = dayOf(3, 17);
  await expect(moved).toContainText(dayOf(3, 16));
  await moved.locator("[data-slot=tooltip-trigger]").focus();
  await expect(page.getByRole("tooltip")).toHaveText(
    `Moved from ${stPatricks} (Saint Patrick's Day: Dublin Journey Payroll Team, IE)`,
  );
});
