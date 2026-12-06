import { randomBytes } from "node:crypto";

import { urls } from "../playwright.config";
import { appIn } from "./frames";
import { expect, test } from "./test";

// A save's toast shows in the App's own frame, not the Shell's.

test.describe("saving a Worker", () => {
  test("shows a toast naming it inside Worker's frame", async ({ page }) => {
    const app = appIn(page);
    const name = `Tobias Toast ${randomBytes(4).toString("hex")}`;

    await page.goto(`${urls.shell}/worker/workers/new`);
    await app.getByRole("textbox", { name: "Name" }).fill(name);
    await app.getByRole("textbox", { name: "Role" }).fill("Glazier");
    await app.getByRole("textbox", { name: "Location" }).fill("Leeds");
    for (const [label, option] of [
      ["Status", "Active"],
      ["Country", "United Kingdom"],
    ]) {
      await app.getByRole("combobox", { name: label }).click();
      await app.getByRole("option", { name: option, exact: true }).click();
    }
    await app
      .getByRole("textbox", { name: "Email" })
      .fill(`${name.replaceAll(" ", ".").toLowerCase()}@example.com`);
    await app.getByLabel("Start date").fill("2026-03-02");
    await app.getByRole("button", { name: "Save" }).click();

    await expect(
      app
        .getByRole("region", { name: "Selected worker" })
        .getByRole("heading", { name }),
    ).toBeVisible();
    await expect(app.getByRole("status")).toHaveText(`Saved ${name}`);
    await expect(page.getByRole("status")).toHaveCount(0);
  });
});
