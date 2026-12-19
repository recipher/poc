import type { Page } from "@playwright/test";

import { isolatedWorkerUrl, urls } from "../playwright.config";
import { maintenanceUrls } from "../stub/config.ts";
import { apps, appIn, open } from "./frames";
import { expect, test, user } from "./test";
import { within } from "./timeouts.ts";

// The Shell's Assistant runs on DynamoDB Local and the fake model, whose
// canned reply streams a word every 150 ms (`playwright.config.ts`). A line
// `call <tool> <input>` in a message directs the fake to call that Tool,
// which the Shell runs against the real Worker and Account, with the real
// credential.

/** The seeded Account Brightside Homes (Account's seed), which has 6 Workers. */
const brightside = { id: "01KHA4R700G65WGGBC6TEJW7C0" };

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
 * Has the stand-in Time propose Leave with `input`, and gives the card,
 * the panel's `count`th, once its reply has ended and it can be confirmed.
 */
async function propose(
  { panel, message }: Pick<ReturnType<typeof assistantOn>, "panel" | "message">,
  input: { days: number; ref: string; flaky?: true; lost?: true },
  count = 1,
) {
  await message.fill(
    `Some Leave, please\ncall time_request_leave ${JSON.stringify(input)}`,
  );
  await message.press("Enter");
  const cards = panel.getByRole("group", { name: "Request Leave · Time" });
  await expect(cards).toHaveCount(count, within(20_000));
  const card = cards.nth(count - 1);
  await expect(card.getByRole("button", { name: "Confirm" })).toBeEnabled(
    within(20_000),
  );
  return card;
}

/**
 * Opens the Assistant's panel over Worker, on a screen wide enough for the
 * panel to float rather than fill it.
 */
async function openAssistant(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${urls.shell}/worker`);
  await expect(
    appIn(page).getByRole("heading", { level: 1, name: "Worker" }),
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
      appIn(tab).getByRole("heading", { level: 1, name: "Worker" }),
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
        const line = element.querySelector("[data-testid='status-line']");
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
    await expect(panel.getByTestId("status-line")).toHaveCount(0);

    // The link Worker returned opens the record, in place.
    await panel.getByRole("link", { name: "Kenji Watanabe" }).click();
    await expect(page).toHaveURL(/\/worker\/workers\/[0-9A-Z]{26}$/);
    await expect(
      appIn(page).getByRole("heading", { name: "Kenji Watanabe" }),
    ).toBeVisible();
    await expect(panel).toBeVisible();
  });

  test("says so, with no Try again, when the App it asks is down for maintenance", async ({
    page,
  }) => {
    // The Shell whose Worker is under Maintenance shares the suite's
    // Session: sign in to the suite's first.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${urls.shell}/home`);
    await expect(apps(page)).toBeVisible();
    // Over Worker, as the other journeys are, which also has its server
    // answer once before the Assistant asks it: a dev server's first answer
    // can take longer than the 3 seconds the Shell waits for an App's list
    // of Tools, and an App that hasn't said it's in Maintenance by then
    // reads as one that didn't answer.
    await page.goto(`${maintenanceUrls.shell}/worker`);
    await expect(
      appIn(page).getByRole("heading", { name: "Worker is under maintenance" }),
    ).toBeVisible(within(20_000));
    const { button, panel, message } = assistantOn(page);
    await open(button, panel);

    await message.fill(
      'How many Workers are called Kenji?\ncall worker_find_workers {"query":"kenji"}',
    );
    await message.press("Enter");

    // Nothing is guessed: the fake repeats what the Shell told it.
    await expect(panel.getByText(/worker_find_workers answered/)).toBeVisible(
      within(20_000),
    );
    const alert = panel.getByRole("alert");
    await expect(alert).toHaveText("Worker is down for maintenance.");
    await expect(alert.getByRole("button", { name: "Try again" })).toHaveCount(
      0,
    );
    await expect(panel.getByText(/^From /)).toHaveCount(0);
  });

  test("says so, with Try again, when the App it asks can't be reached", async ({
    page,
  }) => {
    // Holidays is flagged for Tools, and has no address in this suite.
    const { panel, message } = await openAssistant(page);

    await message.fill(
      'When is the next public holiday in Colombia?\ncall holidays_find_holidays {"country":"CO","from":"2026-12-18"}',
    );
    await message.press("Enter");

    // Nothing is guessed: the fake repeats what the Shell told it.
    await expect(
      panel.getByText(/holidays_find_holidays answered/),
    ).toBeVisible(within(20_000));
    const alert = panel.getByRole("alert");
    await expect(alert).toContainText("Holidays didn’t answer.");
    await expect(panel.getByText(/^From /)).toHaveCount(0);

    // Try again asks Holidays once more, which still doesn't answer.
    await alert.getByRole("button", { name: "Try again" }).click();
    await expect(panel.getByRole("button", { name: "Stop" })).toHaveCount(
      0,
      within(20_000),
    );
    await expect(panel.getByRole("alert")).toContainText(
      "Holidays didn’t answer.",
    );
    await expect(
      panel.getByRole("alert").getByRole("button", { name: "Try again" }),
    ).toBeVisible();
  });

  test("says so, with Try again, when a Tool its App lists fails the call", async ({
    page,
  }) => {
    const { panel, message } = await openAssistant(page);

    // The stand-in Time lists this Tool and fails every call to it, over
    // HTTP: a 500.
    await message.fill(
      "How much annual leave do I have left?\ncall time_get_my_time_off",
    );
    await message.press("Enter");

    // Nothing is guessed: the fake repeats what the Shell told it.
    await expect(panel.getByText(/time_get_my_time_off answered/)).toBeVisible(
      within(20_000),
    );
    const alert = panel.getByRole("alert");
    await expect(alert).toContainText("Time didn’t answer.");
    await expect(
      alert.getByRole("button", { name: "Try again" }),
    ).toBeVisible();
    await expect(panel.getByText(/^From /)).toHaveCount(0);
  });

  test("stops at the next tool call once the User has signed out in another tab", async ({
    page,
    context,
  }) => {
    const { panel, message } = await openAssistant(page);
    const other = await context.newPage();
    await other.setViewportSize({ width: 1280, height: 800 });
    await other.goto(`${urls.shell}/home`);
    await expect(apps(other)).toBeVisible();

    // Mid-Conversation: one lookup answered, then one the fake waits
    // before making, while the User signs out in the other tab.
    await message.fill(
      'How many Workers are called Kenji?\ncall worker_find_workers {"query":"kenji"}',
    );
    await message.press("Enter");
    // Shown once the reply has ended, when the next message can be sent.
    await expect(panel.getByText("From Worker")).toBeVisible(within(20_000));
    // On to an App that follows no Nudges, and wait for its page: Worker's
    // list reloads at each Worker another spec changes, and a page asked
    // for once signed out sends the tab to sign in before the reply fails.
    await apps(page).getByRole("link", { name: "Access" }).click();
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Access" }),
    ).toBeVisible();
    await message.fill(
      'And Aiko?\nwait 6000\ncall worker_find_workers {"query":"aiko"}',
    );
    await message.press("Enter");
    await expect(panel.getByRole("button", { name: "Stop" })).toBeVisible();

    const menu = other.getByRole("menu");
    await open(
      other.locator("header").getByRole("button", { name: user("alice").name }),
      menu,
    );
    await menu.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(
      other.getByRole("heading", { name: "Sign in as…" }),
    ).toBeVisible();

    // Worker refuses the signed-out Session's credential: the reply fails,
    // with nothing looked up.
    await expect(panel.getByRole("alert")).toHaveText(
      /The Assistant couldn’t reply\./,
      within(20_000),
    );
    await expect(panel.getByText(/worker_find_workers found/)).toHaveCount(1);
    await expect(panel.getByText(/worker_find_workers answered/)).toHaveCount(
      0,
    );
  });

  test("answers how many Workers are in the Brightside Homes Account, from Account and Worker", async ({
    page,
  }) => {
    const { panel, message } = await openAssistant(page);

    // The Account by its name, then its Workers by the id Account gives.
    await message.fill(
      [
        "How many Workers are in the Brightside Homes Account?",
        'call account_find_accounts {"query":"Brightside Homes"}',
        `call worker_find_workers {"account":"${brightside.id}"}`,
      ].join("\n"),
    );
    await message.press("Enter");

    await expect(panel.getByText(/account_find_accounts found 1/)).toBeVisible(
      within(20_000),
    );
    // Its 6 seeded Workers, and any that other specs have added to it since.
    await expect(
      panel.getByText(/worker_find_workers found ([6-9]|\d\d)\b/),
    ).toBeVisible();
    await expect(panel.getByText("From Account and Worker")).toBeVisible();
    await expect(
      panel.getByRole("link", { name: "Kenji Watanabe" }),
    ).toBeVisible();

    // The link Account returned opens the Account, in place.
    await panel.getByRole("link", { name: "Brightside Homes" }).click();
    await expect(page).toHaveURL(
      new RegExp(`/account/accounts/${brightside.id}$`),
    );
    await expect(
      appIn(page).getByRole("heading", { name: "Brightside Homes" }),
    ).toBeVisible();
  });

  test("proposes an action on a card, which Cancel cancels and a later message puts out of date, and does nothing", async ({
    page,
  }) => {
    const { panel, message } = await openAssistant(page);
    const cards = panel.getByRole("group", { name: "Request Leave · Time" });

    // The stand-in Time proposes: its own summary, and nothing done.
    await message.fill(
      'Two days off next week, please\ncall time_request_leave {"days":2}',
    );
    await message.press("Enter");

    await expect(cards).toHaveCount(1, within(20_000));
    const first = cards.first();
    await expect(first.getByText("To confirm")).toBeVisible();
    await expect(first.getByText("Annual leave, 2 days")).toBeVisible();
    await expect(
      first.getByText(
        "Nothing is requested until you confirm. To change it, tell the Assistant.",
      ),
    ).toBeVisible();
    await expect(panel.getByText("From Time")).toBeVisible(within(20_000));
    await expect(first.getByRole("button", { name: "Confirm" })).toBeEnabled();
    // The model was told only that it waits.
    await expect(
      panel.getByText(/time_request_leave answered: \{"proposed":/),
    ).toBeVisible();

    // Minimised, the pill asks for it.
    await panel.getByRole("button", { name: "Minimise" }).click();
    const pill = page.getByRole("button", {
      name: "Show the Assistant: Confirm: Request Leave?",
    });
    await expect(pill).toBeVisible();
    await pill.click();

    // Another message puts it out of date, with a card of its own.
    await message.fill('Make it three\ncall time_request_leave {"days":3}');
    await message.press("Enter");

    await expect(first.getByText("Out of date")).toBeVisible();
    await expect(
      first.getByText("Replaced by a later message. Nothing was requested."),
    ).toBeVisible();
    await expect(first.getByRole("button")).toHaveCount(0);
    await expect(cards).toHaveCount(2, within(20_000));
    const second = cards.nth(1);
    await expect(second.getByText("Annual leave, 3 days")).toBeVisible();
    await expect(second.getByRole("button", { name: "Confirm" })).toBeEnabled(
      within(20_000),
    );

    await second.getByRole("button", { name: "Cancel" }).click();

    await expect(second.getByText("Cancelled")).toBeVisible();
    await expect(second.getByRole("button")).toHaveCount(0);

    // Both stay in the Conversation, as they ended.
    await page.reload();
    await expect(cards).toHaveCount(2);
    await expect(cards.first().getByText("Out of date")).toBeVisible();
    await expect(cards.nth(1).getByText("Cancelled")).toBeVisible();
  });

  test("requests the Leave once on Confirm, and the card keeps saying so", async ({
    page,
  }) => {
    const { panel, message } = await openAssistant(page);
    const ref = crypto.randomUUID();

    const first = await propose({ panel, message }, { days: 2, ref });
    await first.getByRole("button", { name: "Confirm" }).click();

    await expect(first.getByText("Requested", { exact: true })).toBeVisible(
      within(20_000),
    );
    await expect(first.getByRole("button")).toHaveCount(0);
    await expect(
      first.getByRole("link", { name: "See it in Time" }),
    ).toHaveAttribute("href", "/time");

    // It stays in the Conversation, as it ended.
    await page.reload();
    await expect(first.getByText("Requested", { exact: true })).toBeVisible();

    // Time has it: a later request under the same ref counts its 2 days.
    const second = await propose({ panel, message }, { days: 1, ref }, 2);
    await expect(
      second.getByText("Annual leave, 1 day, with 2 days already requested"),
    ).toBeVisible();
    await expect(first.getByText("Requested", { exact: true })).toBeVisible();
  });

  test("requests the Leave once when Confirm is sent twice at once", async ({
    page,
  }) => {
    const { panel, message } = await openAssistant(page);
    const ref = crypto.randomUUID();
    // A double click the panel couldn't stop: the Shell gets Confirm twice.
    let sent = 0;
    await page.route("**/assistant/proposals/confirm", async (route) => {
      const [answer] = await Promise.all([route.fetch(), route.fetch()]);
      sent += 2;
      await route.fulfill({ response: answer });
    });

    const first = await propose({ panel, message }, { days: 2, ref });
    await first.getByRole("button", { name: "Confirm" }).dblclick();

    // Whichever of the two the panel was answered, the card ends Requested.
    await expect(first.getByText("Requested", { exact: true })).toBeVisible(
      within(20_000),
    );
    expect(sent).toBe(2);

    const second = await propose({ panel, message }, { days: 1, ref }, 2);
    await expect(
      second.getByText("Annual leave, 1 day, with 2 days already requested"),
    ).toBeVisible();
  });

  test("puts a card out of date on Confirm when what Time would do has changed since", async ({
    page,
    context,
  }) => {
    // Three replies, in two tabs.
    test.slow();
    const { panel, message } = await openAssistant(page);
    const ref = crypto.randomUUID();
    const waiting = await propose({ panel, message }, { days: 2, ref });

    // Meanwhile, in another tab, a day is requested under the same ref.
    const other = await context.newPage();
    const elsewhere = await openAssistant(other);
    const quick = await propose(elsewhere, { days: 1, ref });
    await quick.getByRole("button", { name: "Confirm" }).click();
    await expect(quick.getByText("Requested", { exact: true })).toBeVisible(
      within(20_000),
    );
    await other.close();

    await waiting.getByRole("button", { name: "Confirm" }).click();

    await expect(waiting.getByText("Out of date")).toBeVisible(within(20_000));
    await expect(
      waiting.getByText(
        "It has changed since: it would now be “Annual leave, 2 days, with 1 day already requested”. Nothing was requested. To request that, tell the Assistant.",
      ),
    ).toBeVisible();
    await expect(waiting.getByRole("button")).toHaveCount(0);

    // Nothing was requested: only the other tab's day counts.
    const next = await propose({ panel, message }, { days: 3, ref }, 2);
    await expect(
      next.getByText("Annual leave, 3 days, with 1 day already requested"),
    ).toBeVisible();
  });

  test("says Not requested when Time can't answer for the User, and requests it on Try again", async ({
    page,
  }) => {
    const { panel, message } = await openAssistant(page);
    const ref = crypto.randomUUID();

    const first = await propose(
      { panel, message },
      { days: 2, ref, flaky: true },
    );
    await first.getByRole("button", { name: "Confirm" }).click();

    await expect(
      first.getByText("Not requested: Time isn’t available just now."),
    ).toBeVisible(within(20_000));
    await first.getByRole("button", { name: "Try again" }).click();

    await expect(first.getByText("Requested", { exact: true })).toBeVisible(
      within(20_000),
    );
    const second = await propose({ panel, message }, { days: 1, ref }, 2);
    await expect(
      second.getByText("Annual leave, 1 day, with 2 days already requested"),
    ).toBeVisible();
  });

  test("says it couldn't tell when Time fails once it has begun, and finds it requested, once, on Try again", async ({
    page,
  }) => {
    const { panel, message } = await openAssistant(page);
    const ref = crypto.randomUUID();

    const first = await propose(
      { panel, message },
      { days: 2, ref, lost: true },
    );
    await first.getByRole("button", { name: "Confirm" }).click();

    await expect(
      first.getByText(
        "Couldn’t tell whether it was requested: Time didn’t give a clear answer. Check in Time before you try again.",
      ),
    ).toBeVisible(within(20_000));
    await expect(
      first.getByRole("link", { name: "Check in Time" }),
    ).toHaveAttribute("href", "/time");
    await first.getByRole("button", { name: "Try again" }).click();

    await expect(first.getByText("Requested", { exact: true })).toBeVisible(
      within(20_000),
    );
    // Requested the first time, and not again: its 2 days count once.
    const second = await propose({ panel, message }, { days: 1, ref }, 2);
    await expect(
      second.getByText("Annual leave, 1 day, with 2 days already requested"),
    ).toBeVisible();
  });

  test("looks things up afresh for each later message of a Conversation, from Worker and then Account and Worker", async ({
    page,
  }) => {
    const { panel, message } = await openAssistant(page);

    await message.fill(
      'How many Workers are called Kenji?\ncall worker_find_workers {"query":"kenji"}',
    );
    await message.press("Enter");
    // Shown once the reply has ended, when the next message can be sent.
    await expect(panel.getByText("From Worker")).toBeVisible(within(20_000));

    // The second message's lookups reach both Apps, the first's replayed.
    await message.fill(
      [
        "And how many are in the Brightside Homes Account?",
        'call account_find_accounts {"query":"Brightside Homes"}',
        `call worker_find_workers {"account":"${brightside.id}"}`,
      ].join("\n"),
    );
    await message.press("Enter");
    await expect(panel.getByText(/account_find_accounts found 1/)).toBeVisible(
      within(20_000),
    );
    await expect(
      panel.getByText(/worker_find_workers found ([6-9]|\d\d)\b/),
    ).toBeVisible();
    await expect(panel.getByText("From Account and Worker")).toBeVisible();

    // And the third's, by the search that answered the first.
    await message.fill(
      'And Kenji again?\ncall worker_find_workers {"query":"kenji"}',
    );
    await message.press("Enter");
    await expect(panel.getByText("From Worker")).toHaveCount(2, within(20_000));
    await expect(panel.getByText(/worker_find_workers found 1\b/)).toHaveCount(
      2,
    );
    await expect(panel.getByRole("alert")).toHaveCount(0);
  });

  test("opens the Brightside Homes Account's page when asked to, saying so while it does and after", async ({
    page,
  }) => {
    const { panel, message } = await openAssistant(page);
    // Only a link a Tool returned in the Conversation can be opened.
    await message.fill(
      'Which Account is Brightside Homes?\ncall account_find_accounts {"query":"Brightside Homes"}',
    );
    await message.press("Enter");
    await expect(panel.getByText(/account_find_accounts found 1/)).toBeVisible(
      within(20_000),
    );
    await expect(panel.getByText("From Account")).toBeVisible();
    await expect(page).toHaveURL(/\/worker$/);
    // The status line shows only for a moment: note what it says.
    await panel.evaluate((element) => {
      const seen = new Set<string>();
      (window as { statuses?: Set<string> }).statuses = seen;
      new MutationObserver(() => {
        const line = element.querySelector("[data-testid='status-line']");
        if (line?.textContent) seen.add(line.textContent);
      }).observe(element, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });

    await message.fill(
      `Take me to Brightside Homes\ncall open_page {"address":"/account/accounts/${brightside.id}"}`,
    );
    await message.press("Enter");

    // The tab moves by itself, in place, with the panel still open.
    await expect(page).toHaveURL(
      new RegExp(`/account/accounts/${brightside.id}$`),
      within(20_000),
    );
    await expect(
      appIn(page).getByRole("heading", { name: "Brightside Homes" }),
    ).toBeVisible();
    await expect(panel.getByText(/The page was asked to open/)).toBeVisible(
      within(20_000),
    );
    await expect(panel.getByText("Opened", { exact: true })).toBeVisible();
    expect(
      await page.evaluate(() => [
        ...((window as { statuses?: Set<string> }).statuses ?? []),
      ]),
    ).toEqual(["Opening Brightside Homes…"]);
    // Only Account answered a Tool, and only in the first reply.
    await expect(panel.getByText(/^From /)).toHaveCount(1);
  });

  test("is drawn but disabled in an Isolated App", async ({ page }) => {
    await page.goto(`${isolatedWorkerUrl}/`);

    await expect(
      page.getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();
    await expect(assistantOn(page).button).toBeDisabled();
  });
});

// paula is a Payroll manager of Acme Construction alone: she may use
// Account's Tools, and Brightside Homes isn't among the Accounts she sees.
test.describe("the Assistant, for a User who can't see the record", () => {
  test.use({ user: "paula" });

  test("can't find the Brightside Homes Account among those they can see, and never says it doesn't exist", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${urls.shell}/account`);
    await expect(
      appIn(page).getByRole("heading", { name: "Acme Construction" }),
    ).toBeVisible();
    const { button, panel, message } = assistantOn(page);
    await open(button, panel);

    await message.fill(
      'How many Workers are in the Brightside Homes Account?\ncall account_find_accounts {"query":"Brightside Homes"}',
    );
    await message.press("Enter");

    await expect(
      panel.getByText("I can't find Brightside Homes among those you can see."),
    ).toBeVisible(within(20_000));
    await expect(panel.getByText("From Account")).toBeVisible();
    await expect(
      panel.getByRole("link", { name: "Brightside Homes" }),
    ).toHaveCount(0);
  });
});
