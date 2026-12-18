import type { Page } from "@playwright/test";

import { isolatedWorkerUrl, urls } from "../playwright.config";
import { apps, appIn, open } from "./frames";
import { expect, test } from "./test";
import { within } from "./timeouts.ts";

// The Shell's Assistant runs on DynamoDB Local and the fake model, whose
// canned reply streams a word every 150 ms (`playwright.config.ts`). A line
// `call <tool> <input>` in a message directs the fake to call that Tool,
// which the Shell runs against the real Worker, with the real credential.

/** The header's Assistant button and the panel, on `page`. */
function assistantOn(page: Page) {
  const panel = page.getByRole("region", { name: "Assistant" });
  return {
    button: page.locator("header").getByRole("button", { name: "Assistant" }),
    panel,
    message: panel.getByRole("textbox", { name: "Message" }),
  };
}

/**
 * Opens the Assistant's panel over Worker, on a screen wide enough for the
 * panel to float rather than fill it.
 */
async function openAssistant(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${urls.shell}/worker`);
  await expect(
    appIn(page).getByRole("heading", { name: "Workers" }),
  ).toBeVisible();
  const assistant = assistantOn(page);
  await open(assistant.button, assistant.panel);
  return assistant;
}

test.describe("the Assistant", () => {
  // One at a time: they're all Alice's, who may have one reply in flight.
  test.describe.configure({ mode: "default" });

  test("streams a reply, and stays open and streaming while the User moves to another App", async ({
    page,
  }) => {
    const { button, panel, message } = await openAssistant(page);

    await expect(button).toHaveAttribute("aria-pressed", "true");
    await message.fill("How do I add a Worker?");
    await message.press("Enter");

    await expect(
      panel.getByText("How do I add a Worker?").first(),
    ).toBeVisible();
    await expect(panel.getByText(/This is the Assistant/)).toBeVisible();

    // While it's still streaming, on to another App.
    await apps(page).getByRole("link", { name: "Account" }).click();
    await expect(page).toHaveURL(/\/account/);
    await expect(panel).toBeVisible();
    await expect(panel.getByText(/Ask another question/)).toBeVisible(
      within(20_000),
    );
  });

  test("ends a reply scrolled right to the bottom, padding and all", async ({
    page,
  }) => {
    const { panel, message } = await openAssistant(page);
    // Short enough that the reply overflows the transcript.
    await page.setViewportSize({ width: 1280, height: 300 });

    await message.fill("How do I add a Worker?");
    await message.press("Enter");
    await expect(panel.getByText(/Ask another question/)).toBeVisible(
      within(20_000),
    );
    await expect(panel.getByTestId("cursor")).toHaveCount(0);

    const transcript = panel.getByTestId("transcript");
    await expect
      .poll(() =>
        transcript.evaluate((element) => ({
          overflows: element.scrollHeight > element.clientHeight,
          gapBelow:
            element.scrollHeight - element.scrollTop - element.clientHeight,
        })),
      )
      .toEqual({ overflows: true, gapBelow: 0 });
  });

  test("comes back open, with its draft, after a reload, but starts closed in a new tab", async ({
    page,
    context,
  }) => {
    const { button, panel, message } = await openAssistant(page);
    await message.fill("Half a question");

    await page.reload();

    await expect(panel).toBeVisible();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(message).toHaveValue("Half a question");

    const tab = await context.newPage();
    await tab.goto(`${urls.shell}/worker`);
    await expect(
      appIn(tab).getByRole("heading", { name: "Workers" }),
    ).toBeVisible();
    const inTab = assistantOn(tab);
    await expect(inTab.button).toHaveAttribute("aria-pressed", "false");
    await expect(inTab.panel).toBeHidden();
  });

  test("shows a reply started before a reload once it lands", async ({
    page,
  }) => {
    const { panel, message } = await openAssistant(page);
    await message.fill("What is a Worker?");
    await message.press("Enter");
    await expect(panel.getByText(/This is the Assistant/)).toBeVisible();

    await page.reload();

    await expect(panel.getByText("What is a Worker?").first()).toBeVisible();
    await expect(panel.getByText("Replying…")).toBeVisible();
    await expect(panel.getByRole("button", { name: "Stop" })).toBeVisible();
    await expect(panel.getByText(/Ask another question/)).toBeVisible(
      within(20_000),
    );
    await expect(panel.getByText("Replying…")).toBeHidden();
  });

  test("looks Workers up in Worker, saying so while it does and after, with a link that opens the record", async ({
    page,
  }) => {
    const { panel, message } = await openAssistant(page);
    // The status line shows only while Worker answers: note what it says.
    await panel.evaluate((element) => {
      const seen = new Set<string>();
      (window as { lookups?: Set<string> }).lookups = seen;
      new MutationObserver(() => {
        const line = element.querySelector("[data-testid='lookup']");
        if (line?.textContent) seen.add(line.textContent);
      }).observe(element, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });

    await message.fill(
      'How many Workers are called Kenji?\ncall worker_find_workers {"query":"kenji"}',
    );
    await message.press("Enter");

    await expect(panel.getByText(/worker_find_workers found 1/)).toBeVisible(
      within(20_000),
    );
    await expect(panel.getByText("From Worker")).toBeVisible();
    expect(
      await page.evaluate(() => [
        ...((window as { lookups?: Set<string> }).lookups ?? []),
      ]),
    ).toEqual(["Looking in Worker…"]);
    await expect(panel.getByTestId("lookup")).toHaveCount(0);

    // The link Worker returned opens the record, in place.
    await panel.getByRole("link", { name: "Kenji Watanabe" }).click();
    await expect(page).toHaveURL(/\/worker\/workers\/[0-9A-Z]{26}$/);
    await expect(
      appIn(page).getByRole("heading", { name: "Kenji Watanabe" }),
    ).toBeVisible();
    await expect(panel).toBeVisible();
  });

  test("is drawn but disabled in an Isolated App", async ({ page }) => {
    await page.goto(`${isolatedWorkerUrl}/`);

    await expect(page.getByRole("heading", { name: "Workers" })).toBeVisible();
    await expect(assistantOn(page).button).toBeDisabled();
  });
});
