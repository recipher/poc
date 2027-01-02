import { entitiesUrl, stubUrl, users } from "../config.ts";
import {
  expect,
  open,
  openFilters,
  rowsIn,
  startingWith,
  test,
} from "../test.ts";

// An Account team member's access from the form to the end of it (ADR 0123):
// ines, whose team covers GB, and so Acme Construction, by the links
// `e2e/fga.ts` writes as the Account App would.

/** Acme Construction's Legal Entities, as the list orders them. */
const acmes = [
  "Acme Construction Ireland Ltd",
  "Acme Construction Ltd",
  "Acme Construction (Scotland) Ltd",
];

test("an Administrator adds an Account team, whose member reads its Accounts' Legal Entities until it's Archived, and again once it's restored", async ({
  page,
  browser,
}) => {
  test.slow();
  const name = "Account Journey Team";
  await open(page, `${entitiesUrl}/teams/new`);
  const form = page.getByRole("form", { name: "Add an Operations team" });
  await form.getByLabel("Name").fill(name);
  await form.getByRole("combobox", { name: "Team kind" }).click();
  await page.getByRole("option", { name: "Account", exact: true }).click();
  await form.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: "United Kingdom" }).click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(`Added ${name}`)).toBeVisible();
  await expect(
    page.getByText("Covers Accounts in United Kingdom"),
  ).toBeVisible();
  const teamUrl = page.url();
  await page
    .getByRole("textbox", { name: "Add a member" })
    .fill(users.ines.email);
  await page.getByRole("button", { name: "Add member" }).click();
  await expect(
    page.getByRole("list", { name: "Members" }).getByText(users.ines.email),
  ).toBeVisible();

  await open(page, `${entitiesUrl}/teams`);
  await openFilters(page);
  await page.getByRole("combobox", { name: "Team kind" }).click();
  await page.getByRole("option", { name: "Account", exact: true }).click();
  await expect(page).toHaveURL(/kind=account/);
  await expect(
    page.getByRole("link", { name: new RegExp(name) }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /UK HR Team/ })).toHaveCount(0);

  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await context.request.post(`${stubUrl}/__test/session`, {
    data: { user: "ines" },
  });
  const theirs = await context.newPage();
  const rows = rowsIn(theirs, "Legal Entities");
  await open(theirs, `${entitiesUrl}/entities`);
  await expect(rows).toHaveText(startingWith(acmes));
  await expect(
    theirs.getByRole("navigation", { name: "Sections" }).getByRole("link"),
  ).toHaveText(["Legal Entities", "Schedules"]);
  await expect(
    theirs.getByRole("link", { name: "Add Legal Entity" }),
  ).toHaveCount(0);
  await rows.filter({ hasText: /^Acme Construction Ltd/ }).click();
  const selected = theirs.getByRole("region", {
    name: "Selected Legal Entity",
  });
  await expect(
    selected.getByRole("heading", { name: "Acme Construction Ltd" }),
  ).toBeVisible();
  for (const link of ["Edit", "Workers", "Changes"]) {
    await expect(selected.getByRole("link", { name: link })).toHaveCount(0);
  }

  // Brightside Homes, Inc., in the US.
  await theirs.goto(`${entitiesUrl}/entities/01KJK1WYRTYSDK9DYGNKH26GH0`);
  await expect(
    theirs.getByRole("heading", { name: "Not permitted" }),
  ).toBeVisible();

  await open(page, teamUrl);
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Archive", exact: true })
    .click();
  await expect(
    page.getByText("Covers no Accounts while it’s Archived"),
  ).toBeVisible();
  // Once the local OpenFGA's 10 s check cache lets go.
  await expect(async () => {
    await theirs.goto(`${entitiesUrl}/entities`);
    await expect(
      theirs.getByText("You don’t have access to this in Entities."),
    ).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 30_000 });

  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(
    page.getByText("Covers Accounts in United Kingdom"),
  ).toBeVisible();
  await expect(async () => {
    await theirs.goto(`${entitiesUrl}/entities`);
    await expect(rows).toHaveText(startingWith(acmes), { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await context.close();
});
