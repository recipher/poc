import { entitiesUrl, stubUrl, users } from "../config.ts";
import { may } from "../fga-check.ts";
import { expect, open, openFilters, rowsIn, test } from "../test.ts";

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
  await open(page, `${entitiesUrl}/teams`);
  await page.getByRole("link", { name: "Add Operations team" }).click();
  const team = page.getByRole("form", { name: "Add an Operations team" });
  await team.getByLabel("Name").fill("Dublin Journey Payroll Team");
  await team.getByRole("combobox", { name: "Team kind" }).click();
  await page.getByRole("option", { name: "Payroll", exact: true }).click();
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
  const set = page.getByRole("region", { name: "Selected Milestone set" });
  await set
    .getByRole("group", { name: "Milestone set" })
    .getByLabel("Name")
    .fill("Monthly with Dublin sign-off");
  await set
    .getByRole("button", { name: "Add Milestone before the Pay date" })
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
  const entity = page.getByRole("region", { name: "Selected Legal Entity" });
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
  const payGroup = entity.getByRole("group", { name: "First Pay group" });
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
  await rowsIn(page, "Schedules")
    .filter({ hasText: /^Monthly/ })
    .click();
  // The App header's Generate Schedules carries the Pay group once its
  // page shows.
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: "Operations Journey Ltd Monthly",
    }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Generate Schedules" }).click();
  await page
    .getByRole("group", { name: "Whole year" })
    .getByRole("button", { name: String(nextYear) })
    .click();
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page).toHaveURL(/\/generations\/[0-9A-Z]{26}\?/);
  await page
    .getByRole("region", { name: "Result" })
    .getByRole("link", { name: "View", exact: true })
    .click();

  // March's Team sign-off moved off Saint Patrick's Day, to the working day
  // before it, away from the Pay date, its tooltip naming the team. In the
  // years the seed holds, 2027 and 2028, 17 Mar is a Wednesday or a Friday.
  const grid = page.getByRole("table", { name: "Schedules" });
  const march = grid.getByRole("row").filter({
    has: page.locator("[data-pay-period]", { hasText: `Mar ${nextYear}` }),
  });
  const moved = march.locator('[data-milestone="Team sign-off"]');
  const stPatricks = dayOf(3, 17);
  await expect(moved).toContainText(dayOf(3, 16));
  // By the keyboard: a tooltip ignores a focus that follows a click.
  await page.keyboard.press("Tab");
  await moved.locator("[data-slot=tooltip-trigger]").focus();
  await expect(page.getByRole("tooltip")).toHaveText(
    `Moved from ${stPatricks} (Saint Patrick's Day: Dublin Journey Payroll Team, IE)`,
  );
});

test("an Administrator adds themselves and a colleague to an Operations team and removes one, and FGA follows, giving nothing in Entities", async ({
  page,
  browser,
}) => {
  await open(page, `${entitiesUrl}/teams/new`);
  const form = page.getByRole("form", { name: "Add an Operations team" });
  await form.getByLabel("Name").fill("Members Journey Team");
  await form.getByRole("combobox", { name: "Team kind" }).click();
  await page.getByRole("option", { name: "Payroll", exact: true }).click();
  await form.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: "Ireland" }).click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Added Members Journey Team")).toBeVisible();
  await expect(page).toHaveURL(/\/teams\/[0-9A-Z]{26}$/);
  const team = `operations_team:${/\/teams\/([0-9A-Z]{26})/.exec(page.url())![1]}`;

  // Its page opens on Used by, and Edit in its place, back to it once saved.
  const tabs = page.getByRole("navigation", { name: "Operations team" });
  await expect(tabs.getByRole("link")).toHaveText([
    "Used by",
    "Members",
    "Changes",
  ]);
  await expect(
    page.getByText("This Operations team operates no Legal Entity yet."),
  ).toBeVisible();
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await expect(page).toHaveURL(/\/teams\/[0-9A-Z]{26}\/edit$/);
  const edit = page.getByRole("form", { name: "Edit Members Journey Team" });
  await edit.getByLabel("Name").fill("Members Journey Team Two");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved Members Journey Team Two")).toBeVisible();
  await expect(page).toHaveURL(/\/teams\/[0-9A-Z]{26}$/);

  // An Administrator views the team's records, but opens no file yet.
  const { alice, bob } = users;
  expect(await may(alice.email, "can_view", team)).toBe(true);
  expect(await may(alice.email, "can_exchange_files", team)).toBe(false);

  await page.getByRole("link", { name: "Members", exact: true }).click();
  const add = page.getByRole("form", { name: "Add a member" });
  const members = page.getByRole("list", { name: "Members" });
  await add.getByLabel("Add a member").fill("bob@elsewhere.test");
  await add.getByRole("button", { name: "Add member" }).click();
  await expect(
    page.getByText("Enter an email at one of our own domains: example.com"),
  ).toBeVisible();
  for (const { email } of [alice, bob]) {
    await add.getByLabel("Add a member").fill(email);
    await add.getByRole("button", { name: "Add member" }).click();
    await expect(members.getByText(email)).toBeVisible();
    expect(await may(email, "can_exchange_files", team)).toBe(true);
    expect(await may(email, "can_view", "app:files")).toBe(true);
  }

  // Bob, a member and nothing else, opens Entities, for their team's Legal
  // Entities alone, of which there are none, and Track.
  for (const app of ["app:entities", "app:track"]) {
    expect(await may(bob.email, "can_view", app)).toBe(true);
  }
  const asBob = await browser.newContext({ ignoreHTTPSErrors: true });
  await asBob.request.post(`${stubUrl}/__test/session`, {
    data: { user: "bob" },
  });
  const bobs = await asBob.newPage();
  await bobs.goto(`${entitiesUrl}/entities`);
  await expect(bobs.getByRole("link", { name: "Schedules" })).toBeVisible();
  await expect(
    bobs.getByRole("link", { name: "Operations Teams" }),
  ).toHaveCount(0);
  await expect(bobs.getByText("Recipher Ltd")).toHaveCount(0);
  await asBob.close();

  await members.getByRole("button", { name: `Remove ${bob.email}` }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove", exact: true })
    .click();
  await expect(page.getByText(`Removed ${bob.email}`)).toBeVisible();
  await expect(members.getByRole("listitem")).toHaveCount(1);
  expect(await may(bob.email, "can_exchange_files", team)).toBe(false);
  for (const app of ["app:files", "app:entities", "app:track"]) {
    expect(await may(bob.email, "can_view", app)).toBe(false);
  }

  await page.getByRole("link", { name: "Changes" }).last().click();
  await expect(page.getByText(bob.email).first()).toBeVisible();

  // Archived, it offers only Restore, which opens it to change again, its
  // members kept.
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Archive", exact: true })
    .click();
  await expect(
    page.getByText("Archived Members Journey Team Two"),
  ).toBeVisible();
  const restore = page.getByRole("button", { name: "Restore", exact: true });
  const editLink = page.getByRole("link", { name: "Edit", exact: true });
  await expect(restore).toBeVisible();
  await expect(editLink).toHaveCount(0);
  await restore.click();
  await expect(
    page.getByText("Restored Members Journey Team Two"),
  ).toBeVisible();
  await expect(editLink).toBeVisible();
  await expect(restore).toHaveCount(0);
  expect(await may(alice.email, "can_exchange_files", team)).toBe(true);
});

test("an Administrator adds a Finance team, whose member joins the team in FGA but gains nothing in Files", async ({
  page,
}) => {
  await open(page, `${entitiesUrl}/teams/new`);
  const form = page.getByRole("form", { name: "Add an Operations team" });
  await form.getByLabel("Name").fill("Finance Journey Team");
  await form.getByRole("combobox", { name: "Team kind" }).click();
  await page.getByRole("option", { name: "Finance", exact: true }).click();
  await form.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: "Ireland" }).click();
  await form.getByRole("button", { name: "Save" }).click();

  // Its page opens on Members, as it has no Used by.
  await expect(page.getByText("Added Finance Journey Team")).toBeVisible();
  await expect(page).toHaveURL(/\/teams\/[0-9A-Z]{26}\/members$/);
  await expect(
    page.getByText("This team gives its members no access yet."),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Operations team" }).getByRole("link"),
  ).toHaveText(["Members", "Changes"]);

  // Nobody else’s, as another test adds and removes bob.
  const finn = "finn@example.com";
  const team = `operations_team:${/\/teams\/([0-9A-Z]{26})/.exec(page.url())![1]}`;
  const add = page.getByRole("form", { name: "Add a member" });
  await add.getByLabel("Add a member").fill(finn);
  await add.getByRole("button", { name: "Add member" }).click();
  await expect(
    page.getByRole("list", { name: "Members" }).getByText(finn),
  ).toBeVisible();
  expect(await may(finn, "member", team)).toBe(true);
  expect(await may(finn, "can_view", "app:files")).toBe(false);
});

test("an Administrator adds an HR team, whose member gets the Worker App and Time and nothing else, and filters the teams to HR", async ({
  page,
}) => {
  const name = "HR Journey Team";
  await open(page, `${entitiesUrl}/teams/new`);
  const form = page.getByRole("form", { name: "Add an Operations team" });
  await form.getByLabel("Name").fill(name);
  await form.getByRole("combobox", { name: "Team kind" }).click();
  await page.getByRole("option", { name: "HR", exact: true }).click();
  await form.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: "Ireland" }).click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(`Added ${name}`)).toBeVisible();
  await expect(page.getByText("Covers Workers in Ireland")).toBeVisible();

  const hugh = "hugh@example.com";
  await page.getByRole("textbox", { name: "Add a member" }).fill(hugh);
  await page.getByRole("button", { name: "Add member" }).click();
  await expect(
    page.getByRole("list", { name: "Members" }).getByText(hugh),
  ).toBeVisible();
  expect(await may(hugh, "hr_member", "coverage:IE")).toBe(true);
  expect(await may(hugh, "hr_member", "coverage:GB")).toBe(false);
  for (const [app, allowed] of Object.entries({
    worker: true,
    time: true,
    account: false,
    entities: false,
    track: false,
    files: false,
  })) {
    expect(await may(hugh, "can_view", `app:${app}`), app).toBe(allowed);
  }

  await open(page, `${entitiesUrl}/teams`);
  await openFilters(page);
  await page.getByRole("combobox", { name: "Team kind" }).click();
  await page.getByRole("option", { name: "HR", exact: true }).click();
  await expect(page).toHaveURL(/kind=hr/);
  // Not by name, as another test Archives the seeded UK HR Team meanwhile.
  const teams = rowsIn(page, "Operations teams");
  await expect(teams.filter({ hasNotText: /HR$/ })).toHaveCount(0);
  await expect(teams.filter({ hasText: "HR Journey" })).toBeVisible();
});

test("the seeded HR and Account teams cover GB and give their members their Apps, until an Administrator Archives one", async ({
  page,
}) => {
  const helen = "helenward@recipher.co.uk";
  const adam = "adamfrost@recipher.co.uk";
  const covers = async (email: string, relation: string) => ({
    country: await may(email, relation, "coverage:GB"),
    region: await may(email, relation, "coverage:GB-SCT"),
  });
  expect(await covers(adam, "account_team_member")).toEqual({
    country: true,
    region: false,
  });
  for (const app of ["app:account", "app:entities", "app:track"]) {
    expect(await may(adam, "can_view", app)).toBe(true);
    expect(await may(helen, "can_view", app)).toBe(false);
  }
  expect(await may(adam, "can_view", "app:worker")).toBe(false);

  await open(page, `${entitiesUrl}/teams?q=UK%20HR`);
  await page.getByRole("link", { name: /UK HR Team/ }).click();
  await expect(
    page.getByText("Covers Workers in United Kingdom"),
  ).toBeVisible();
  const helens = async () => ({
    covers: await may(helen, "hr_member", "coverage:GB"),
    worker: await may(helen, "can_view", "app:worker"),
    time: await may(helen, "can_view", "app:time"),
  });
  expect(await helens()).toEqual({ covers: true, worker: true, time: true });

  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Archive", exact: true })
    .click();
  await expect(
    page.getByText("Covers no Workers while it’s Archived"),
  ).toBeVisible();
  expect(await helens()).toEqual({ covers: false, worker: false, time: false });

  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(
    page.getByText("Covers Workers in United Kingdom"),
  ).toBeVisible();
  expect(await helens()).toEqual({ covers: true, worker: true, time: true });
});
