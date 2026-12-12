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
  await expect(page).toHaveURL(`${entitiesUrl}/entities?belongs-to=${harbour}`);
  await expect(rows.getByRole("link")).toHaveText([
    /Harbour Property Group Ltda\./,
    /Harbour Property Group Portugal, Lda\./,
  ]);

  // Searched too, by a registration number typed without its spaces.
  await list
    .getByRole("searchbox", { name: "Search legal entities" })
    .fill("509 123456");
  await expect(page).toHaveURL(
    `${entitiesUrl}/entities?q=509+123456&belongs-to=${harbour}`,
  );
  await expect(rows.getByRole("link")).toHaveText([
    /Harbour Property Group Portugal, Lda\./,
  ]);

  // Opening one keeps the query, highlights its row, and shows its page.
  await rows.getByRole("link", { name: /Portugal/ }).click();
  await expect(page).toHaveURL(
    new RegExp(
      `/entities/01KJBT5WD57154QHX5BWPE3TJB\\?q=509\\+123456&belongs-to=${harbour}$`,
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
      .getByRole("link", { name: "Changes" }),
  ).toHaveAttribute(
    "href",
    `/entities/01KJBT5WD57154QHX5BWPE3TJB/changes?q=509+123456&belongs-to=${harbour}`,
  );
  // It opens on its Pay groups, its two named in its header.
  await expect(
    legalEntity.getByRole("list", { name: "Pay groups" }),
  ).toContainText(
    "Four-weekly from Mon 5 Jan 2026 · paid 1 day before the period ends",
  );
  await expect(legalEntity.locator("header")).toContainText(
    "Pay groups2: Four-weekly, Monthly",
  );

  // The sections strip keeps it too.
  await expect(
    page
      .getByRole("navigation", { name: "Sections" })
      .getByRole("link", { name: "Legal Entities" }),
  ).toHaveAttribute("href", `/entities?q=509+123456&belongs-to=${harbour}`);

  // Back to the Internal ones, from the page: the search stays.
  await list.getByRole("combobox", { name: "Belongs to" }).click();
  await page.getByRole("option", { name: "Internal" }).click();
  await expect(page).toHaveURL(
    new RegExp(
      `/entities/01KJBT5WD57154QHX5BWPE3TJB\\?q=509\\+123456&belongs-to=internal$`,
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
  await open(page, `${entitiesUrl}/entities?belongs-to=internal`);

  // Add opens beside the list, pre-selecting Internal from the filter.
  await page
    .getByRole("region", { name: "Legal Entities" })
    .getByRole("link", { name: "Add" })
    .click();
  await expect(page).toHaveURL(
    `${entitiesUrl}/entities/new?belongs-to=internal`,
  );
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
  // Its own Payroll provider, before its First pay group's.
  const payrollProvider = form
    .getByRole("combobox", { name: "Payroll provider" })
    .first();
  await payrollProvider.click();
  await page.getByRole("option", { name: /Lohnwerk GmbH/ }).click();
  await form.getByRole("combobox", { name: "Operations team" }).click();
  await page.getByRole("option", { name: "UK Payroll Team" }).click();
  await form.getByLabel("Registration number (optional)").fill("HRB 4711");

  // Its first Pay group, named from its Pay frequency until typed over.
  const firstPayGroup = form.getByRole("group", { name: "First pay group" });
  await firstPayGroup.getByRole("combobox", { name: "Pay frequency" }).click();
  await page.getByRole("option", { name: "Monthly", exact: true }).click();
  await expect(firstPayGroup.getByLabel("Name")).toHaveValue("Monthly");
  await firstPayGroup.getByRole("combobox", { name: "Pay frequency" }).click();
  await page.getByRole("option", { name: "Fortnightly" }).click();
  await expect(firstPayGroup.getByLabel("Name")).toHaveValue("Fortnightly");
  // Its calendar's month and year lists get to the day.
  await firstPayGroup.getByLabel("Period start").click();
  const calendar = page.locator("[data-slot=calendar]");
  await calendar
    .getByRole("combobox", { name: "Choose the Year" })
    .selectOption("2026");
  await calendar
    .getByRole("combobox", { name: "Choose the Month" })
    .selectOption("0");
  await calendar.locator('[data-day="2026-01-05"] button').click();
  await expect(firstPayGroup.getByLabel("Period start")).toHaveText(
    "5 Jan 2026",
  );
  await firstPayGroup.getByRole("combobox", { name: "Pay date rule" }).click();
  await page
    .getByRole("option", { name: "Days after the period ends" })
    .click();
  await firstPayGroup.getByLabel("Days", { exact: true }).fill("3");
  await form.getByRole("button", { name: "Save" }).click();

  // It opens on its Pay groups, with a toast, the list's query kept.
  const legalEntity = page.getByRole("article");
  await expect(
    legalEntity.getByRole("heading", { level: 2, name: "Recipher GmbH" }),
  ).toBeVisible();
  await expect(page.getByText("Added Recipher GmbH")).toBeVisible();
  await expect(page).toHaveURL(
    /\/entities\/[0-9A-Z]{26}\?belongs-to=internal$/,
  );

  // Its Pay group's rule, in words, in its header and on its tab.
  const inWords =
    "Fortnightly from Mon 5 Jan 2026 · paid 3 days after the period ends";
  await expect(legalEntity.locator("header")).toContainText(
    `Pay group${inWords}`,
  );
  await expect(
    legalEntity.getByRole("list", { name: "Pay groups" }),
  ).toContainText(`Fortnightly${inWords}`);

  // Its Changes, on their tab, say it and its Pay group were added, and
  // that it's Internal.
  await legalEntity.getByRole("link", { name: "Changes" }).click();
  const changes = legalEntity.getByRole("list", { name: "Changes" });
  await expect(changes.getByRole("listitem")).toHaveCount(2);
  await expect(changes.getByRole("listitem").nth(0)).toContainText(
    "Pay group Fortnightly",
  );
  await expect(changes).toContainText("Belongs toInternal");

  // An Account's, pre-selected from the address, as Account's tab links.
  await open(page, `${entitiesUrl}/entities/new?belongs-to=${acme}`);
  await expect(belongsTo).toHaveText("Acme Construction");
  await form
    .getByLabel("Legal name")
    .fill("Acme Construction Ireland (No. 2) Ltd");
  await form.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: "Ireland" }).click();
  await payrollProvider.click();
  await page.getByRole("option", { name: /Liffey Payroll Bureau/ }).click();
  await form.getByRole("combobox", { name: "Operations team" }).click();
  await page.getByRole("option", { name: "UK Payroll Team" }).click();
  await firstPayGroup.getByRole("combobox", { name: "Pay frequency" }).click();
  await page.getByRole("option", { name: "Monthly", exact: true }).click();
  await firstPayGroup.getByRole("combobox", { name: "Pay date rule" }).click();
  await page
    .getByRole("option", { name: "On the last day of the period" })
    .click();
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

/** Evergreen Maintenance K.K.'s seeded id. */
const evergreen = "01KJ8CRWFYGFEB5AXEY9XCAXXQ";

test("an Administrator Archives a Legal Entity, then restores it from Show archived", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${entitiesUrl}/entities/${evergreen}?q=evergreen`);
  const list = page.getByRole("region", { name: "Legal Entities" });
  const rows = list.getByRole("list", { name: "Legal Entities" });
  const legalEntity = page.getByRole("article");
  // Its header's actions, not its Pay groups'.
  const header = legalEntity.locator("header", {
    has: page.getByRole("heading", { level: 2 }),
  });
  await expect(rows.getByRole("link")).toHaveText([
    /Evergreen Maintenance K\.K\./,
  ]);

  // Archive asks first, then leaves it out of the list, still open.
  await header.getByRole("button", { name: "Archive" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Archive Evergreen Maintenance K.K.?",
  });
  await expect(dialog).toContainText(
    "It leaves the list of legal entities but still opens by its link. You can restore it from Show archived.",
  );
  await dialog.getByRole("button", { name: "Archive" }).click();
  await expect(
    page.getByText("Archived Evergreen Maintenance K.K."),
  ).toBeVisible();
  await expect(header.getByRole("button", { name: "Restore" })).toBeVisible();
  await expect(list.getByText(/No legal entities match/)).toBeVisible();

  // Show archived lists it, and Restore, unasked, puts it back.
  await list.getByRole("link", { name: "Show archived" }).click();
  await expect(rows.getByRole("link")).toHaveText([
    /Evergreen Maintenance K\.K\./,
  ]);
  await rows.getByRole("link", { name: /Evergreen/ }).click();
  await header.getByRole("button", { name: "Restore" }).click();
  await expect(
    page.getByText("Restored Evergreen Maintenance K.K."),
  ).toBeVisible();
  await expect(header.getByRole("button", { name: "Archive" })).toBeVisible();

  // Its Changes, on their tab, have both, newest first, by Alice, with
  // Archived Yes or No, after its seeded Pay group's Added and its own,
  // which says whom it belongs to.
  await legalEntity.getByRole("link", { name: "Changes" }).click();
  const changes = legalEntity
    .getByRole("list", { name: "Changes" })
    .getByRole("listitem");
  await expect(changes).toHaveCount(4);
  await expect(changes.nth(0)).toContainText(/^Restored\s*Alice/);
  await expect(changes.nth(0)).toContainText("ArchivedYes → No");
  await expect(changes.nth(1)).toContainText(/^Archived\s*Alice/);
  await expect(changes.nth(1)).toContainText("ArchivedNo → Yes");
  await expect(changes.nth(2)).toContainText(/^Added\s*Pay group/);
  await expect(changes.nth(3)).toContainText(/^Added/);
  await expect(changes.nth(3)).toContainText("Belongs toEvergreen Maintenance");
});

/** Dunmore Estates (Pty) Ltd's seeded id, in South Africa. */
const dunmore = "01KJWTZN4WHJ1FT5QZZJDNVH6B";

test("an Administrator edits a Legal Entity, and its Changes show what changed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${entitiesUrl}/entities/${dunmore}?q=dunmore`);
  const legalEntity = page.getByRole("article");

  // Edit opens beside the list, keeping the query, Belongs to read-only.
  await legalEntity.getByRole("link", { name: "Edit", exact: true }).click();
  await expect(page).toHaveURL(
    `${entitiesUrl}/entities/${dunmore}/edit?q=dunmore`,
  );
  const form = page.getByRole("region", { name: "Selected legal entity" });
  await expect(
    form.getByRole("heading", { name: "Edit Dunmore Estates (Pty) Ltd" }),
  ).toBeVisible();
  await expect(form.getByLabel("Belongs to")).toHaveValue("Dunmore Estates");
  await expect(form.getByText("A legal entity never moves")).toBeVisible();

  await form
    .getByLabel("Legal name")
    .fill("Dunmore Estates Holdings (Pty) Ltd");
  await form.getByLabel("Registration number (optional)").fill("");
  await form.getByRole("button", { name: "Save" }).click();

  // Its page, with a toast, the list's query kept.
  await expect(
    legalEntity.getByRole("heading", {
      level: 2,
      name: "Dunmore Estates Holdings (Pty) Ltd",
    }),
  ).toBeVisible();
  await expect(
    page.getByText("Saved Dunmore Estates Holdings (Pty) Ltd"),
  ).toBeVisible();
  await expect(page).toHaveURL(`${entitiesUrl}/entities/${dunmore}?q=dunmore`);

  // The Edited Change, on its Changes tab, lists only what changed.
  await legalEntity.getByRole("link", { name: "Changes" }).click();
  const edited = legalEntity
    .getByRole("list", { name: "Changes" })
    .getByRole("listitem")
    .first();
  await expect(edited).toContainText(/^Edited\s*Alice/);
  await expect(edited).toContainText(
    "Legal nameDunmore Estates (Pty) Ltd → Dunmore Estates Holdings (Pty) Ltd",
  );
  await expect(edited).toContainText(
    "Registration number2015/123456/07 → None",
  );
  await expect(edited).not.toContainText("Country");
});
