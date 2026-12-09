import { isolatedWorkerUrl, urls } from "../playwright.config";
import { apps, appIn, open } from "./frames";
import { expect, test } from "./test";

const large = { width: 1280, height: 800 };

// The Shell's Assistant runs on DynamoDB Local and the fake model, whose
// canned reply streams a word every 150 ms (`playwright.config.ts`).

test.describe("the Assistant", () => {
  test("streams a reply, and stays open and streaming while the User moves to another App", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    await page.goto(`${urls.shell}/worker`);
    await expect(
      appIn(page).getByRole("heading", { name: "Workers" }),
    ).toBeVisible();
    const button = page
      .locator("header")
      .getByRole("button", { name: "Assistant" });
    const panel = page.getByRole("region", { name: "Assistant" });

    await open(button, panel);
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(
      panel.getByTitle("Where the Assistant knows you are"),
    ).toHaveText("Worker · /");
    await panel
      .getByRole("textbox", { name: "Message" })
      .fill("How do I add a Worker?");
    await panel.getByRole("textbox", { name: "Message" }).press("Enter");

    await expect(
      panel.getByText("How do I add a Worker?").first(),
    ).toBeVisible();
    await expect(panel.getByText(/This is the Assistant/)).toBeVisible();

    // While it's still streaming, on to another App.
    await apps(page).getByRole("link", { name: "Account" }).click();
    await expect(page).toHaveURL(/\/account/);
    await expect(panel).toBeVisible();
    await expect(panel.getByText(/Ask another question/)).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      panel.getByTitle("Where the Assistant knows you are"),
    ).toHaveText(/^Account · /);
  });

  test("is drawn but disabled in an Isolated App", async ({ page }) => {
    await page.goto(`${isolatedWorkerUrl}/`);

    await expect(page.getByRole("heading", { name: "Workers" })).toBeVisible();
    await expect(
      page.locator("header").getByRole("button", { name: "Assistant" }),
    ).toBeDisabled();
  });
});
