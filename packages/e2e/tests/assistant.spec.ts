import { isolatedWorkerUrl, urls } from "../playwright.config";
import { apps, appIn, open } from "./frames";
import { expect, test } from "./test";

const large = { width: 1280, height: 800 };

// The Shell's Assistant runs on DynamoDB Local and the fake model, whose
// canned reply streams a word every 150 ms (`playwright.config.ts`).

test.describe("the Assistant", () => {
  // One at a time: they're all Alice's, who may have one reply in flight.
  test.describe.configure({ mode: "default" });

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

  test("comes back open, with its draft, after a reload, but starts closed in a new tab", async ({
    page,
    context,
  }) => {
    await page.setViewportSize(large);
    await page.goto(`${urls.shell}/worker`);
    const button = page
      .locator("header")
      .getByRole("button", { name: "Assistant" });
    const panel = page.getByRole("region", { name: "Assistant" });
    await open(button, panel);
    await panel
      .getByRole("textbox", { name: "Message" })
      .fill("Half a question");

    await page.reload();

    await expect(panel).toBeVisible();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(panel.getByRole("textbox", { name: "Message" })).toHaveValue(
      "Half a question",
    );

    const tab = await context.newPage();
    await tab.goto(`${urls.shell}/worker`);
    await expect(
      appIn(tab).getByRole("heading", { name: "Workers" }),
    ).toBeVisible();
    await expect(
      tab.locator("header").getByRole("button", { name: "Assistant" }),
    ).toHaveAttribute("aria-pressed", "false");
    await expect(tab.getByRole("region", { name: "Assistant" })).toBeHidden();
  });

  test("shows a reply started before a reload once it lands", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    await page.goto(`${urls.shell}/worker`);
    const button = page
      .locator("header")
      .getByRole("button", { name: "Assistant" });
    const panel = page.getByRole("region", { name: "Assistant" });
    await open(button, panel);
    await panel
      .getByRole("textbox", { name: "Message" })
      .fill("What is a Worker?");
    await panel.getByRole("textbox", { name: "Message" }).press("Enter");
    await expect(panel.getByText(/This is the Assistant/)).toBeVisible();

    await page.reload();

    await expect(panel.getByText("What is a Worker?").first()).toBeVisible();
    await expect(panel.getByText("Replying…")).toBeVisible();
    await expect(panel.getByRole("button", { name: "Stop" })).toBeVisible();
    await expect(panel.getByText(/Ask another question/)).toBeVisible({
      timeout: 20_000,
    });
    await expect(panel.getByText("Replying…")).toBeHidden();
  });

  test("is drawn but disabled in an Isolated App", async ({ page }) => {
    await page.goto(`${isolatedWorkerUrl}/`);

    await expect(page.getByRole("heading", { name: "Workers" })).toBeVisible();
    await expect(
      page.locator("header").getByRole("button", { name: "Assistant" }),
    ).toBeDisabled();
  });
});
