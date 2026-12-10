import { entitiesUrl } from "../config.ts";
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
  await page
    .getByRole("region", { name: "Payroll Providers" })
    .getByRole("link", { name: "Add" })
    .click();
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
  await expect(usedBy.getByRole("list", { name: "Overrides" })).toHaveCount(0);

  // Liffey's: the Pay group under Overrides, with its Legal Entity.
  await open(page, `${entitiesUrl}/providers/${liffey}`);
  const overrides = page
    .getByRole("article")
    .getByRole("list", { name: "Overrides" });
  await expect(overrides.getByRole("listitem")).toHaveText([
    /^Contractors\s*Granite & Co Pty Ltd$/,
  ]);

  // Which links to its row on its Legal Entity's Pay groups tab.
  await overrides.getByRole("link", { name: "Contractors" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/entities/${granite}#pay-group-[0-9A-Z]{26}$`),
  );
  await expect(
    page.getByRole("heading", { level: 2, name: "Granite & Co Pty Ltd" }),
  ).toBeVisible();
});
