import { entitiesUrl, users } from "../config.ts";
import { may } from "../fga-check.ts";
import { expect, open, test } from "../test.ts";

/** Granite & Co Pty Ltd, seeded with one Pay group, Fortnightly. */
const granite = "01KJJ2W4J6ZR13VRCP9099CPXD";
/** Liffey Payroll Bureau, the seeded External Payroll provider in Ireland. */
const liffey = "01KJ4M8Z2B3W5Q6R7T8V9PP004";

test("an Administrator adds a Payroll provider, chooses it on a Legal Entity, gives one of its Pay groups another, and sees both on Used by", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });

  // A new Payroll provider, added from the list.
  await open(page, `${entitiesUrl}/providers`);
  await page.getByRole("link", { name: "Add payroll provider" }).click();
  const providerForm = page.getByRole("region", {
    name: "Selected payroll provider",
  });
  await expect(
    providerForm.getByRole("heading", { name: "Add a payroll provider" }),
  ).toBeVisible();
  await providerForm.getByLabel("Name").fill("Kestrel Payroll");
  await providerForm.getByRole("radio", { name: "External" }).check();
  await providerForm.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: "Australia" }).click();
  await providerForm.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Added Kestrel Payroll")).toBeVisible();
  await expect(page).toHaveURL(/\/providers\/[0-9A-Z]{26}$/);
  const kestrel = new URL(page.url()).pathname.split("/").at(-1)!;

  // Chosen on Granite & Co Pty Ltd, whose one Pay group follows it.
  await open(page, `${entitiesUrl}/entities/${granite}/edit`);
  const form = page.getByRole("region", { name: "Selected legal entity" });
  await expect(
    form.getByRole("heading", { name: "Edit Granite & Co Pty Ltd" }),
  ).toBeVisible();
  await form.getByRole("combobox", { name: "Payroll provider" }).click();
  await page.getByRole("option", { name: /Kestrel Payroll/ }).click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved Granite & Co Pty Ltd")).toBeVisible();
  const legalEntity = page.getByRole("article");
  await expect(legalEntity.locator("header")).toContainText(
    "Payroll providerKestrel Payroll",
  );

  // A second Pay group, naming its own: Liffey Payroll Bureau.
  await legalEntity.getByRole("link", { name: "Add pay group" }).click();
  await expect(
    form.getByRole("heading", {
      name: "Add a pay group to Granite & Co Pty Ltd",
    }),
  ).toBeVisible();
  const provider = form.getByRole("combobox", { name: "Payroll provider" });
  await expect(provider).toHaveText("Same as legal entity");
  await form.getByRole("combobox", { name: "Pay frequency" }).click();
  await page.getByRole("option", { name: "Monthly", exact: true }).click();
  await form.getByLabel("Name").fill("Contractors");
  await form.getByRole("combobox", { name: "Pay date rule" }).click();
  await page
    .getByRole("option", { name: "On the last day of the period" })
    .click();
  await provider.click();
  await page.getByRole("option", { name: /Liffey Payroll Bureau/ }).click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Added Contractors")).toBeVisible();

  // Its row names its own; the one that follows says nothing extra.
  const payGroups = legalEntity.getByRole("list", { name: "Pay groups" });
  await expect(
    payGroups.getByRole("listitem").filter({ hasText: "Contractors" }),
  ).toContainText("Provider: Liffey Payroll Bureau");
  await expect(
    payGroups.getByRole("listitem").filter({ hasText: "Fortnightly" }),
  ).not.toContainText("Provider:");

  // Kestrel's Used by: Granite & Co Pty Ltd, with the Pay group following it.
  await open(page, `${entitiesUrl}/providers/${kestrel}`);
  const usedBy = page.getByRole("article");
  await expect(
    usedBy
      .getByRole("list", { name: "Legal entities" })
      .getByRole("link", { name: "Granite & Co Pty Ltd" }),
  ).toBeVisible();
  await expect(
    usedBy
      .getByRole("list", { name: "Granite & Co Pty Ltd’s pay groups" })
      .getByRole("listitem"),
  ).toHaveText(["Fortnightly"]);

  // Liffey's: the same Legal Entity, with only the Pay group that names it,
  // badged Override.
  await open(page, `${entitiesUrl}/providers/${liffey}`);
  const liffeysPayGroups = page
    .getByRole("article")
    .getByRole("list", { name: "Granite & Co Pty Ltd’s pay groups" });
  await expect(liffeysPayGroups.getByRole("listitem")).toHaveText([
    /^Contractors\s*Override$/,
  ]);

  // Which links to its row on its Legal Entity's Pay groups tab.
  await liffeysPayGroups.getByRole("link", { name: "Contractors" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/entities/${granite}#pay-group-[0-9A-Z]{26}$`),
  );
  await expect(
    page.getByRole("heading", { level: 2, name: "Granite & Co Pty Ltd" }),
  ).toBeVisible();
});

test("an Administrator lists a Payroll provider's domain and adds a member, whose access goes with an Archive, comes back, and ends with the domain", async ({
  page,
}) => {
  await open(page, `${entitiesUrl}/providers/new`);
  const providerForm = page.getByRole("region", {
    name: "Selected payroll provider",
  });
  await providerForm.getByLabel("Name").fill("Members Journey Payroll");
  await providerForm.getByRole("radio", { name: "External" }).check();
  await providerForm.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: "Ireland" }).click();
  await providerForm.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Added Members Journey Payroll")).toBeVisible();
  await expect(page).toHaveURL(/\/providers\/[0-9A-Z]{26}$/);
  const provider = `payroll_provider:${new URL(page.url()).pathname.split("/").at(-1)!}`;
  const email = "perry@paytech.test";
  /** What being a member gives them, or not. */
  const expectAccess = async (allowed: boolean) => {
    for (const [relation, object] of [
      ["can_exchange_files", provider],
      ["can_view", "app:files"],
      ["can_view", "app:entities"],
    ] as const) {
      expect(await may(email, relation, object)).toBe(allowed);
    }
    // Track shares Entities' viewers, but not a Payroll provider's members.
    expect(await may(email, "can_view", "app:track")).toBe(false);
  };

  await page.getByRole("link", { name: "Members", exact: true }).click();
  const domain = page.getByRole("form", { name: "Add an email domain" });
  await domain.getByLabel("Add an email domain").fill("gmail.com");
  await expect(
    domain.getByText("Anyone can get an email at gmail.com."),
  ).toBeVisible();
  await domain
    .getByLabel("Add an email domain")
    .fill(users.alice.email.split("@")[1]!);
  await domain.getByRole("button", { name: "Add domain" }).click();
  await expect(page.getByText("That’s one of our own domains")).toBeVisible();
  await domain.getByLabel("Add an email domain").fill("paytech.test");
  await domain.getByRole("button", { name: "Add domain" }).click();
  await expect(page.getByText("Added paytech.test")).toBeVisible();

  const add = page.getByRole("form", { name: "Add a member" });
  await add.getByLabel("Add a member").fill(email);
  await add.getByRole("button", { name: "Add member" }).click();
  const members = page.getByRole("list", { name: "Members" });
  await expect(members.getByText(email)).toBeVisible();
  await expectAccess(true);

  await page.getByRole("button", { name: "Archive", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Its 1 member loses their access at once");
  await expect(dialog).toContainText("No legal entity uses it");
  await dialog.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("Archived Members Journey")).toBeVisible();
  await expectAccess(false);
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("Restored Members Journey")).toBeVisible();
  await expectAccess(true);

  await page.getByRole("link", { name: "Members", exact: true }).click();
  await page.getByRole("button", { name: "Remove paytech.test" }).click();
  await expect(dialog).toContainText("This ends 1 membership at it");
  await dialog.getByRole("button", { name: "Remove" }).click();
  await expect(
    page.getByText("This payroll provider has no members yet."),
  ).toBeVisible();
  await expectAccess(false);
});

test("an Administrator records a Payroll provider's Overseas basis, and a new Country removes it, saying so first", async ({
  page,
}) => {
  await open(page, `${entitiesUrl}/providers/new`);
  const providerForm = page.getByRole("region", {
    name: "Selected payroll provider",
  });
  await providerForm.getByLabel("Name").fill("Overseas Journey Payroll");
  await providerForm.getByRole("radio", { name: "External" }).check();
  await providerForm.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: "Ireland" }).click();
  await providerForm.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Added Overseas Journey Payroll")).toBeVisible();

  await page.getByRole("link", { name: "Overseas basis" }).click();
  await expect(page.getByText("None is recorded, so files")).toBeVisible();
  const form = page.getByRole("form", { name: "Overseas basis" });
  await form.getByRole("combobox", { name: "Legal ground" }).click();
  await page
    .getByRole("option", { name: "UK international data transfer agreement" })
    .click();
  await form.getByLabel("Reference").fill("DPA-14");
  await form.getByLabel("Review date").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Today/ })
    .click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved the overseas basis of")).toBeVisible();
  await expect(page.getByText("In force until the end of")).toBeVisible();

  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await providerForm.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: "Germany" }).click();
  await expect(
    page.getByText("Changing the country removes the overseas basis"),
  ).toBeVisible();
  await providerForm.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved Overseas Journey Payroll")).toBeVisible();
  await page.getByRole("link", { name: "Overseas basis" }).click();
  await expect(page.getByText("None is recorded, so files")).toBeVisible();
});
