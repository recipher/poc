import { archivedAccount, entitiesUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

/** Harbour Property Group's seeded id, in Entities' Copy of Accounts. */
const harbour = "01KJRFX500SHZX7MWT5JRFK92V";

test("an Administrator filters by whom they belong to, and every link keeps the query", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${entitiesUrl}/entities`);
  const list = page.getByRole("region", { name: "Legal Entities" });
  const rows = list.getByRole("list", { name: "Legal Entities" });

  // Every seeded Legal Entity, a page of 10 at a time.
  await expect(list.getByText("Page 1 of 2")).toBeVisible();

  // The setup Archived Cobalt Facilities' Copy, which Belongs to marks.
  await list.getByRole("combobox", { name: "Belongs to" }).click();
  await expect(
    page.getByRole("option", { name: `${archivedAccount.name} (archived)` }),
  ).toBeVisible();

  // Filtered to Harbour Property Group, only its two show.
  await page.getByRole("option", { name: "Harbour Property Group" }).click();
  await expect(page).toHaveURL(`${entitiesUrl}/entities?owner=${harbour}`);
  await expect(rows.getByRole("link")).toHaveText([
    /Harbour Property Group Ltda\./,
    /Harbour Property Group Portugal, Lda\./,
  ]);

  // Searched too, by a registration number typed without its spaces.
  await list
    .getByRole("searchbox", { name: "Search legal entities" })
    .fill("509 123456");
  await expect(page).toHaveURL(
    `${entitiesUrl}/entities?q=509+123456&owner=${harbour}`,
  );
  await expect(rows.getByRole("link")).toHaveText([
    /Harbour Property Group Portugal, Lda\./,
  ]);

  // Opening one keeps the query, highlights its row, and shows its page.
  await rows.getByRole("link", { name: /Portugal/ }).click();
  await expect(page).toHaveURL(
    new RegExp(
      `/entities/01KJBT5WD57154QHX5BWPE3TJB\\?q=509\\+123456&owner=${harbour}$`,
    ),
  );
  const legalEntity = page.getByRole("article");
  await expect(
    legalEntity.getByRole("heading", {
      level: 2,
      name: "Harbour Property Group Portugal, Lda.",
    }),
  ).toBeVisible();
  await expect(legalEntity).toContainText("Portugal");
  await expect(legalEntity).toContainText("509123456");
  await expect(rows.getByRole("link", { name: /Portugal/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(
    legalEntity
      .getByRole("navigation", { name: "Legal entity" })
      .getByRole("link", { name: "Details" }),
  ).toHaveAttribute(
    "href",
    `/entities/01KJBT5WD57154QHX5BWPE3TJB?q=509+123456&owner=${harbour}`,
  );

  // The sections strip keeps it too.
  await expect(
    page
      .getByRole("navigation", { name: "Sections" })
      .getByRole("link", { name: "Legal Entities" }),
  ).toHaveAttribute("href", `/entities?q=509+123456&owner=${harbour}`);

  // Back to the Internal ones, from the page: the search stays.
  await list.getByRole("combobox", { name: "Belongs to" }).click();
  await page.getByRole("option", { name: "Internal" }).click();
  await expect(page).toHaveURL(
    new RegExp(
      `/entities/01KJBT5WD57154QHX5BWPE3TJB\\?q=509\\+123456&owner=internal$`,
    ),
  );
  await expect(list.getByText(/No legal entities match/)).toBeVisible();
});

test("an Administrator opens a Legal Entity by its address, and an unknown one isn't found", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${entitiesUrl}/entities/01KJ4M8Z2B3W5Q6R7T8V9XYZA1`);

  const legalEntity = page.getByRole("article");
  await expect(
    legalEntity.getByRole("heading", { level: 2, name: "Recipher Ltd" }),
  ).toBeVisible();
  await expect(legalEntity).toContainText("Internal");
  await expect(legalEntity).not.toContainText(/owner/i);

  await page.goto(`${entitiesUrl}/entities/01KJ4M8Z2B3W5Q6R7T8V9XYZZZ`);
  await expect(
    page.getByRole("heading", { name: "Legal entity not found" }),
  ).toBeVisible();
});
