import { expect, test } from "@playwright/test";
import { examples } from "./examples.ts";

test("the page lists every example and draws the chosen one in either theme", async ({
  page,
}, { project }) => {
  await page.goto("/");
  const links = page.getByRole("navigation").getByRole("link");
  await expect(links).toHaveCount(examples.length);

  await page.getByRole("link", { name: "button Variants" }).click();
  const drawn = page.frameLocator("iframe");
  await expect(drawn.getByRole("button", { name: "Delete" })).toBeVisible();

  const dark = page.getByRole("switch", { name: "Dark" });
  await expect(dark).toBeChecked({ checked: project.name === "dark" });
  await dark.click();
  const other = project.name === "dark" ? "light" : "dark";
  await expect(drawn.locator("html")).toHaveCSS("color-scheme", other);

  // Kept in the address, so a reload after an edit shows the same thing.
  await page.reload();
  await expect(drawn.getByRole("button", { name: "Delete" })).toBeVisible();
  await expect(drawn.locator("html")).toHaveCSS("color-scheme", other);
});

test("an example that doesn’t exist is refused by name", async ({ mount }) => {
  await expect(mount("button/Missing")).rejects.toThrow(
    "The gallery has no example “button/Missing”",
  );
});
