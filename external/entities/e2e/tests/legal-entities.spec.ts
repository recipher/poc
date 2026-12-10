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

/** Acme Construction's seeded id, in Entities' Copy of Accounts. */
const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";

test("an Administrator adds an Internal Legal Entity and an Account's, and a clash names its holder", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${entitiesUrl}/entities?owner=internal`);

  // Add opens beside the list, pre-selecting Internal from the filter.
  await page
    .getByRole("region", { name: "Legal Entities" })
    .getByRole("link", { name: "Add" })
    .click();
  await expect(page).toHaveURL(`${entitiesUrl}/entities/new?owner=internal`);
  const form = page.getByRole("region", { name: "Selected legal entity" });
  await expect(
    form.getByRole("heading", { name: "Add a legal entity" }),
  ).toBeVisible();
  const belongsTo = form.getByRole("combobox", { name: "Belongs to" });
  await expect(belongsTo).toHaveText("Internal");

  // The Archived Account isn't offered.
  await belongsTo.click();
  await expect(
    page.getByRole("option", { name: "Acme Construction" }),
  ).toBeVisible();
  await expect(
    page.getByRole("option", { name: archivedAccount.name }),
  ).toHaveCount(0);
  await page.getByRole("option", { name: "Internal" }).click();

  await form.getByLabel("Legal name").fill("Recipher GmbH");
  await form.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: "Germany" }).click();
  await form.getByLabel("Registration number (optional)").fill("HRB 4711");
  await form.getByRole("button", { name: "Save" }).click();

  // It opens, with a toast, the list's query kept.
  const legalEntity = page.getByRole("article");
  await expect(
    legalEntity.getByRole("heading", { level: 2, name: "Recipher GmbH" }),
  ).toBeVisible();
  await expect(page.getByText("Added Recipher GmbH")).toBeVisible();
  await expect(page).toHaveURL(/\/entities\/[0-9A-Z]{26}\?owner=internal$/);

  // Its Changes tab says it was added, and that it's Internal.
  await legalEntity.getByRole("link", { name: "Changes" }).click();
  const changes = legalEntity.getByRole("list", { name: "Changes" });
  await expect(changes.getByRole("listitem")).toHaveCount(1);
  await expect(changes).toContainText("Added");
  await expect(changes).toContainText("Belongs toInternal");

  // An Account's, pre-selected from the address, as Account's tab links.
  await open(page, `${entitiesUrl}/entities/new?owner=${acme}`);
  await expect(belongsTo).toHaveText("Acme Construction");
  await form
    .getByLabel("Legal name")
    .fill("Acme Construction Ireland (No. 2) Ltd");
  await form.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: "Ireland" }).click();
  // Held already in Ireland, ignoring spaces.
  await form.getByLabel("Registration number (optional)").fill("654 321");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(
    form.getByText(
      "Acme Construction Ireland Ltd already has this registration number in Ireland",
    ),
  ).toBeVisible();

  await form.getByLabel("Registration number (optional)").fill("654322");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(
    legalEntity.getByRole("heading", {
      level: 2,
      name: "Acme Construction Ireland (No. 2) Ltd",
    }),
  ).toBeVisible();
  await expect(
    page.getByText("Added Acme Construction Ireland (No. 2) Ltd"),
  ).toBeVisible();
  await expect(legalEntity).toContainText("Acme Construction");
});

/** Evergreen Maintenance's seeded Legal Entity, in Japan. */
const evergreen = "01KJ8CRWFYGFEB5AXEY9XCAXXQ";

test("an Administrator edits a Legal Entity, and its Changes tab shows what changed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${entitiesUrl}/entities/${evergreen}?q=evergreen`);
  const legalEntity = page.getByRole("article");

  // Edit opens beside the list, keeping the query, Belongs to read-only.
  await legalEntity.getByRole("link", { name: "Edit" }).click();
  await expect(page).toHaveURL(
    `${entitiesUrl}/entities/${evergreen}/edit?q=evergreen`,
  );
  const form = page.getByRole("region", { name: "Selected legal entity" });
  await expect(
    form.getByRole("heading", { name: "Edit Evergreen Maintenance K.K." }),
  ).toBeVisible();
  await expect(form.getByLabel("Belongs to")).toHaveValue(
    "Evergreen Maintenance",
  );
  await expect(form.getByText("A legal entity never moves")).toBeVisible();

  await form.getByLabel("Legal name").fill("Evergreen Maintenance G.K.");
  await form.getByLabel("Registration number (optional)").fill("");
  await form.getByRole("button", { name: "Save" }).click();

  // Its page, with a toast, the list's query kept.
  await expect(
    legalEntity.getByRole("heading", {
      level: 2,
      name: "Evergreen Maintenance G.K.",
    }),
  ).toBeVisible();
  await expect(
    page.getByText("Saved Evergreen Maintenance G.K."),
  ).toBeVisible();
  await expect(page).toHaveURL(
    `${entitiesUrl}/entities/${evergreen}?q=evergreen`,
  );

  // The Edited Change lists only what changed.
  await legalEntity.getByRole("link", { name: "Changes" }).click();
  const edited = legalEntity
    .getByRole("list", { name: "Changes" })
    .getByRole("listitem")
    .first();
  await expect(edited).toContainText("Edited");
  await expect(edited).toContainText(
    "Legal nameEvergreen Maintenance K.K. → Evergreen Maintenance G.K.",
  );
  await expect(edited).toContainText("Registration number1010001234567 → None");
  await expect(edited).not.toContainText("Country");
});
