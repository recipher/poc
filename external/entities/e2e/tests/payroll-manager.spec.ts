import { entitiesUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

// A Payroll manager sees their Accounts' Legal Entities, their Pay groups
// and their Schedules, read-only, and nothing else (ADR 0062): paula, of
// Acme Construction, by the tuples `e2e/fga.ts` writes as the Account App
// would.

test.use({ user: "paula" });

/** Acme Construction's Legal Entities, as the list orders them. */
const acmes = [
  "Acme Construction Ireland Ltd",
  "Acme Construction Ltd",
  "Acme Construction (Scotland) Ltd",
];

test("a Payroll manager sees only their Account's Legal Entities, read-only", async ({
  page,
}) => {
  await open(page, `${entitiesUrl}/entities`);

  const strip = page.getByRole("navigation", { name: "Sections" });
  await expect(strip.getByRole("link")).toHaveText([
    "Legal Entities",
    "Schedules",
  ]);
  const list = page.getByRole("region", { name: "Legal Entities" });
  const rows = list.getByRole("list", { name: "Legal Entities" });
  await expect(rows.locator("[data-legal-name]")).toHaveText(acmes);
  await expect(
    page.getByRole("link", { name: "Add legal entity" }),
  ).toHaveCount(0);

  // Its page, with nothing to change and no link to our internal records.
  await rows
    .getByRole("link")
    .filter({
      has: page.locator("[data-legal-name]", {
        hasText: /^Acme Construction Ltd$/,
      }),
    })
    .click();
  const legalEntity = page.getByRole("region", {
    name: "Selected legal entity",
  });
  await expect(
    legalEntity.getByRole("heading", { name: "Acme Construction Ltd" }),
  ).toBeVisible();
  await expect(
    legalEntity.getByRole("list", { name: "Pay groups" }),
  ).toBeVisible();
  await expect(
    legalEntity.getByText("Northgate Payroll Services"),
  ).toBeVisible();
  await expect(
    legalEntity.getByRole("link", { name: "Northgate Payroll Services" }),
  ).toHaveCount(0);
  await expect(legalEntity.getByRole("link", { name: "Edit" })).toHaveCount(0);
  await expect(legalEntity.getByRole("link", { name: "Changes" })).toHaveCount(
    0,
  );

  // The Schedules list too.
  await open(page, `${entitiesUrl}/schedules`);
  const schedules = page
    .getByRole("region", { name: "Schedules" })
    .getByRole("list", { name: "Legal Entities" });
  await expect(schedules.locator(":scope > li")).toHaveText(
    acmes.map((name) => new RegExp(`^${escaped(name)}`)),
  );
});

test("a Payroll manager is refused another Account's Legal Entity, and an Internal one, by its address", async ({
  page,
}) => {
  // Brightside Homes, Inc., and Recipher Ltd.
  for (const id of [
    "01KJK1WYRTYSDK9DYGNKH26GH0",
    "01KJ4M8Z2B3W5Q6R7T8V9XYZA1",
  ]) {
    await page.goto(`${entitiesUrl}/entities/${id}`);

    await expect(
      page.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
  }
});

/** `text` as a literal in a RegExp. */
function escaped(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
