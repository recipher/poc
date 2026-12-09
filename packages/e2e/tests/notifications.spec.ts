import { randomBytes } from "node:crypto";

import type {
  APIRequestContext,
  Browser,
  FrameLocator,
} from "@playwright/test";

import { isolatedInboxUrl, urls } from "../playwright.config";
import { stubUrl, type UserName } from "../stub/config.ts";
import { chooseCountry } from "./forms";
import { appIn, apps } from "./frames";
import {
  deleteRecordChanged,
  makeRecordChanged,
  notificationsFor,
  triggerRecordChanged,
} from "./novu";
import { expect, signInAtStub, test, user } from "./test";

// Notifications end to end, against the real local Novu's e2e organisation:
// a write's Event goes through the stub's EventBridge to the Inbox's real
// subscriber handler, which triggers the App's workflow in Novu
// (`worker-changed` or `account-changed`). Global setup
// deletes the stub's Users' subscribers, so each run starts with none.

/** How long a Notification may take to reach Novu. */
const delivery = { timeout: 15_000 };

/** A name no seeded or other test's record has. */
function unique(name: string) {
  return `${name} ${randomBytes(4).toString("hex")}`;
}

/** Picks `option` from the Radix Select labelled `label`. */
async function choose(app: FrameLocator, label: string, option: string) {
  await app.getByRole("combobox", { name: label }).click();
  await app.getByRole("option", { name: option, exact: true }).click();
}

/** Saves the form, then waits for the Worker's page it goes to. */
async function save(app: FrameLocator, name: string) {
  await app.getByRole("button", { name: "Save" }).click();
  await expect(
    app
      .getByRole("region", { name: "Selected worker" })
      .getByRole("heading", { name }),
  ).toBeVisible();
}

test.describe("a Change to another User's Worker", () => {
  // Alice, an Administrator, who may use Worker (ADR 0036): bob owns nothing
  // that would let him.

  test("makes a Notification for its Owner in Novu", async ({ page }) => {
    const app = appIn(page);
    const name = unique("Nadia Notify");
    const owner = user("carol").email;

    // Alice adds a Worker with an email of its own, then makes Carol its
    // Owner by giving it hers.
    await page.goto(`${urls.shell}/worker/workers/new`);
    await app.getByRole("textbox", { name: "Name" }).fill(name);
    await app.getByRole("textbox", { name: "Role" }).fill("Site supervisor");
    await app.getByRole("textbox", { name: "Location" }).fill("Porto");
    await choose(app, "Status", "Active");
    await chooseCountry(app, "Portugal");
    await app
      .getByRole("textbox", { name: "Email" })
      .fill(`${name.replaceAll(" ", ".").toLowerCase()}@example.com`);
    await app.getByLabel("Start date").fill("2026-02-01");
    await save(app, name);
    const workerId = new URL(page.url()).pathname.split("/").at(-1);

    await app.getByRole("link", { name: "Edit" }).click();
    await app.getByRole("textbox", { name: "Email" }).fill(owner.toUpperCase());
    await save(app, name);

    await expect(async () => {
      const notifications = (await notificationsFor(owner)).filter(
        (message) => message.subject === name,
      );
      expect(notifications).toEqual([
        expect.objectContaining({
          subject: name,
          content: "Alice Martin added you as a Worker.",
          data: {
            app: "worker",
            path: `/workers/${workerId}`,
            kind: "changed",
            recordId: workerId,
          },
        }),
      ]);
    }).toPass(delivery);
  });
});

test.describe("the bell", () => {
  // Alice, by default: only this test makes her an Owner, since a Worker's
  // email is unique.
  test("rises live for a Change by someone else, and opens the record from its sheet", async ({
    page,
    browser,
  }) => {
    // Sorting after the first seeded Worker, so paging.spec's first page
    // stays the seed's.
    const name = unique("Bella Bell");
    const bell = page.getByRole("button", { name: /^Notifications, / });

    // Alice has the Shell open, with the bell connected and nothing unread.
    await page.goto(`${urls.shell}/home`);
    await expect(bell).toHaveAttribute("data-connected", "true", delivery);
    await expect(bell).toHaveAccessibleName("Notifications, 0 unread");

    // Tom, an Account Owner, whom FGA lets use Worker and Account (ADR
    // 0036), adds a Worker to his Account with Alice's email, so she owns
    // it, and he still may edit it.
    const toms = await browser.newContext();
    await signInAtStub(toms, "tom");
    const tomsPage = await toms.newPage();
    const app = appIn(tomsPage);
    await tomsPage.goto(`${urls.shell}/worker/workers/new`);
    await app.getByRole("textbox", { name: "Name" }).fill(name);
    await app.getByRole("textbox", { name: "Role" }).fill("Analyst");
    await app.getByRole("textbox", { name: "Location" }).fill("Porto");
    await choose(app, "Status", "Active");
    await chooseCountry(app, "Portugal");
    await app.getByRole("textbox", { name: "Email" }).fill(user("alice").email);
    await app.getByRole("combobox", { name: "Account" }).click();
    await app
      .getByRole("option", { name: "Brightside Homes", exact: true })
      .click();
    await app.getByLabel("Start date").fill("2026-03-01");
    await save(app, name);
    const workerId = new URL(tomsPage.url()).pathname.split("/").at(-1);

    // Alice's count rises without a reload, and a toast tells her.
    await expect(bell).toHaveAccessibleName(
      "Notifications, 1 unread",
      delivery,
    );
    await expect(
      page.getByRole("status").getByRole("link", { name: new RegExp(name) }),
    ).toContainText("Tom Hughes added you as a Worker.");

    await bell.click();
    const sheet = page.getByRole("dialog", { name: "Notifications" });
    const row = sheet
      .getByRole("region", { name: "New" })
      .getByRole("link", { name: new RegExp(name) });
    await expect(row).toContainText("Tom Hughes added you as a Worker.");
    await row.click();

    // It opens the Worker's page in the Shell, and is read.
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(`${urls.shell}/worker/workers/${workerId}`);
    await expect(
      appIn(page)
        .getByRole("region", { name: "Selected worker" })
        .getByRole("heading", { name }),
    ).toBeVisible();
    await expect(bell).toHaveAccessibleName(
      "Notifications, 0 unread",
      delivery,
    );

    // With the Inbox open, the next one shows no toast: the bell counts it,
    // and still no toast has shown a moment later. In this test, as only it
    // tells Alice, so the count is hers.
    await page.goto(`${urls.shell}/inbox`);
    await expect(
      appIn(page).getByRole("heading", { name: "Inbox" }),
    ).toBeVisible();
    await expect(bell).toHaveAttribute("data-connected", "true", delivery);
    // Tom, who may edit the Worker but create no Account (ADR 0036),
    // changes its Role.
    await app.getByRole("link", { name: "Edit" }).click();
    await app.getByRole("textbox", { name: "Role" }).fill("Senior analyst");
    await save(app, name);
    await toms.close();
    await expect(bell).toHaveAccessibleName(
      "Notifications, 1 unread",
      delivery,
    );
    await page.waitForTimeout(1000);
    await expect(page.getByRole("status")).toHaveCount(0);
  });
});

/**
 * As `author`, in a context of their own, adds an Account named `name`
 * owned by `owner`, returning its id.
 */
async function addAccountFor(
  browser: Browser,
  author: UserName,
  name: string,
  owner: string,
) {
  const context = await browser.newContext();
  await signInAtStub(context, author);
  const page = await context.newPage();
  const app = appIn(page);
  await page.goto(`${urls.shell}/account/accounts/new`);
  await app.getByRole("textbox", { name: "Name" }).fill(name);
  await app.getByRole("textbox", { name: "Owner email" }).fill(owner);
  await choose(app, "Plan", "Team");
  await choose(app, "Status", "Active");
  await chooseCountry(app, "Portugal");
  await app.getByLabel("Customer since").fill("2026-01-15");
  await app.getByRole("spinbutton", { name: "Seats" }).fill("12");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(
    app
      .getByRole("region", { name: "Selected account" })
      .getByRole("heading", { name }),
  ).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").at(-1)!;
  await context.close();
  return id;
}

test.describe("the Inbox", () => {
  // Bob, whom only these tests make an Owner, of Accounts (whose Owner email
  // needn't be unique), so his Notifications are theirs.
  test.use({ user: "bob" });

  test("shows a new Notification live, filters it by App, and opens its record", async ({
    page,
    browser,
  }) => {
    const name = unique("Inbox Ltd");

    // From the bell's "View all in Inbox", with the Inbox's live connection
    // open before the Change is made.
    await page.goto(`${urls.shell}/home`);
    await page.getByRole("button", { name: /^Notifications, / }).click();
    await page.getByRole("link", { name: "View all in Inbox" }).click();
    await expect(page).toHaveURL(`${urls.shell}/inbox`);
    await expect(page).toHaveTitle("Inbox");
    const inbox = appIn(page);
    await expect(inbox.getByRole("heading", { name: "Inbox" })).toBeVisible();
    for (const link of await apps(page).getByRole("link").all()) {
      await expect(link).not.toHaveAttribute("aria-current");
    }
    await expect(
      inbox.getByRole("region", { name: "Notifications" }),
    ).toHaveAttribute("data-connected", "true", delivery);

    const accountId = await addAccountFor(
      browser,
      "alice",
      name,
      user("bob").email,
    );

    // It arrives without a reload.
    const row = inbox
      .getByRole("list", { name: "Notifications" })
      .getByRole("link", { name: new RegExp(name) });
    await expect(row).toBeVisible(delivery);
    await expect(row).toContainText(
      `Alice Martin added ${name}, and you own it.`,
    );

    // Now he owns an Account, FGA lets him see Account and Worker, and so
    // their folders (ADR 0036), once a reload asks again: FGA's check cache
    // (10 s) may still hold that he sees neither.
    const rail = inbox.getByRole("navigation", { name: "Inbox folders" });
    await expect(async () => {
      await page.reload();
      await expect(rail.getByRole("link", { name: /^Account/ })).toBeVisible({
        timeout: 2000,
      });
    }).toPass({ timeout: 20_000 });

    // Account's folder has it, unread too, and a reload keeps the folder;
    // Worker's doesn't.
    await rail.getByRole("link", { name: /^Worker/ }).click();
    await expect(page).toHaveURL(`${urls.shell}/inbox?app=worker`);
    await expect(row).toBeHidden();
    await rail.getByRole("link", { name: /^Account/ }).click();
    // Before Unread, which otherwise may apply to the folder still showing.
    await expect(page).toHaveURL(`${urls.shell}/inbox?app=account`);
    await inbox.getByRole("button", { name: "Unread" }).click();
    await expect(page).toHaveURL(`${urls.shell}/inbox?app=account&unread=true`);
    await page.reload();
    await expect(row).toBeVisible();
    await expect(inbox.getByRole("button", { name: "Unread" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await row.click();

    // It opens the Account's page in the Shell.
    await expect(page).toHaveURL(`${urls.shell}/account/accounts/${accountId}`);
    // Beside the list, or alone in the profile split while it's bob's only
    // Account.
    await expect(appIn(page).getByRole("heading", { name })).toBeVisible();
  });

  test("marks a Notification unread and read, done, and moves it back to the Inbox", async ({
    page,
    browser,
  }) => {
    const name = unique("Bulk Ltd");
    await page.goto(`${urls.shell}/inbox?unread=true`);
    const inbox = appIn(page);
    await expect(
      inbox.getByRole("region", { name: "Notifications" }),
    ).toHaveAttribute("data-connected", "true", delivery);
    await addAccountFor(browser, "alice", name, user("bob").email);

    const row = inbox
      .getByRole("list", { name: "Notifications" })
      .getByRole("link", { name: new RegExp(name) });
    const unread = inbox.getByRole("button", { name: "Unread", exact: true });
    const rail = inbox.getByRole("navigation", { name: "Inbox folders" });
    const actions = inbox.getByRole("toolbar", {
      name: "Notification actions",
    });
    /** Selects the row, then chooses `action` for it. */
    async function act(action: string) {
      await inbox.getByRole("checkbox", { name: `Select ${name}` }).check();
      await expect(actions.getByText("1 selected")).toBeVisible();
      await actions.getByRole("button", { name: action }).click();
    }

    // Unread, it's in Unread; read, it leaves.
    await expect(row).toBeVisible(delivery);
    await act("Mark read");
    await expect(row).toBeHidden();

    // Unread again, it's back in Unread.
    await unread.click();
    await expect(page).toHaveURL(`${urls.shell}/inbox`);
    await act("Mark unread");
    await unread.click();
    await expect(page).toHaveURL(`${urls.shell}/inbox?unread=true`);
    await expect(row).toBeVisible();

    // Done, it leaves the Inbox for Done, read.
    await act("Mark done");
    await expect(row).toBeHidden();
    await rail.getByRole("link", { name: "Done" }).click();
    await expect(page).toHaveURL(`${urls.shell}/inbox?done=true`);
    await expect(row).toBeVisible();

    // Moved back, it's in the Inbox again, still read.
    await act("Move to Inbox");
    await expect(row).toBeHidden();
    await rail.getByRole("link", { name: /^All Apps/ }).click();
    await expect(row).toBeVisible();
    await unread.click();
    await expect(page).toHaveURL(`${urls.shell}/inbox?unread=true`);
    await expect(row).toBeHidden();
  });

  test("works in Isolation against the local Novu, its rows disabled links", async ({
    page,
    browser,
  }) => {
    const name = unique("Isolated Ltd");
    await addAccountFor(browser, "alice", name, user("bob").email);

    const row = page
      .getByRole("list", { name: "Notifications" })
      .getByRole("link", { name: new RegExp(name) });
    await expect(async () => {
      await page.goto(`${isolatedInboxUrl}/`);
      await expect(row).toBeVisible({ timeout: 2000 });
    }).toPass(delivery);
    await expect(row).toHaveAttribute("aria-disabled", "true");
    await expect(row).not.toHaveAttribute("href");
  });

  // Before each App had its own workflow (ADR 0032), both Apps' Events went
  // to `record-changed`, which `setUpNovu` now deletes. The Notifications it
  // made keep their `data.app`, so they stay in their App's folder.
  test("keeps a Notification made under record-changed in its App's folder once record-changed is deleted", async ({
    page,
    browser,
  }) => {
    const name = unique("Before Split Ltd");
    const bob = user("bob").email;
    // Bob owns an Account, so FGA lets him see Account and Worker, and so
    // their folders (ADR 0036).
    await addAccountFor(browser, "alice", unique("Folders Ltd"), bob);
    await makeRecordChanged();
    try {
      await triggerRecordChanged(bob, {
        subject: name,
        body: `Alice Martin added ${name}, and you own it.`,
        data: {
          app: "account",
          path: "/accounts/before-split",
          kind: "changed",
          recordId: "before-split",
        },
      });
      // Made, before its workflow goes.
      await expect(async () => {
        expect(
          (await notificationsFor(bob)).map(({ subject }) => subject),
        ).toContain(name);
      }).toPass(delivery);
    } finally {
      await deleteRecordChanged();
    }

    const inbox = appIn(page);
    const rail = inbox.getByRole("navigation", { name: "Inbox folders" });
    // Once FGA's check cache (10 s) no longer holds that he sees neither.
    await expect(async () => {
      await page.goto(`${urls.shell}/inbox?app=account`);
      await expect(rail.getByRole("link", { name: /^Worker/ })).toBeVisible({
        timeout: 2000,
      });
    }).toPass({ timeout: 20_000 });
    const row = inbox
      .getByRole("list", { name: "Notifications" })
      .getByRole("link", { name: new RegExp(name) });
    await expect(row).toBeVisible(delivery);
    await expect(row).toContainText(
      `Alice Martin added ${name}, and you own it.`,
    );
    await rail.getByRole("link", { name: /^Worker/ }).click();
    await expect(page).toHaveURL(`${urls.shell}/inbox?app=worker`);
    await expect(row).toBeHidden();
  });
});

/** A ULID no other test's Event has. */
function ulid() {
  const crockford = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const random = [...randomBytes(22)].map((byte) => crockford[byte % 32]);
  return `01KH${random.join("")}`;
}

/**
 * Puts `detail` on the stub's Bus as Holidays' `Sync finished`, as Holidays'
 * Sync Lambda does on a stage: Holidays doesn't run in this suite.
 */
async function announceSyncFinished(
  request: APIRequestContext,
  detail: Record<string, unknown>,
) {
  const response = await request.post(stubUrl, {
    headers: {
      "X-Amz-Target": "AWSEvents.PutEvents",
      "Content-Type": "application/x-amz-json-1.1",
    },
    data: JSON.stringify({
      Entries: [
        {
          EventBusName: "poc-e2e-Bus",
          Source: "poc.holidays",
          DetailType: "Sync finished",
          Detail: JSON.stringify(detail),
        },
      ],
    }),
  });
  expect(response.ok()).toBe(true);
}

test.describe("a Sync finished", () => {
  test("tells the Administrator who started it, for each outcome, linking to the Sync page for its year", async ({
    request,
  }) => {
    // An Administrator no other test tells, so every Notification they have
    // is this test's.
    const email = `sync.${randomBytes(4).toString("hex")}@example.com`;
    const by = { id: `auth0|${email}`, name: "Sam Sync", email };
    const counts = { added: 312, updated: 45, dropped: 12, kept: 8 };
    const outcomes = [
      {
        detail: {
          year: 2027,
          outcome: "finished",
          countries: { done: 230, failed: 0, total: 230 },
        },
        subject: "2027's Holidays Synced",
        body: "312 added, 45 updated and 12 dropped; 8 kept as changed by hand.",
      },
      {
        detail: {
          year: 2028,
          outcome: "finished-with-failures",
          countries: { done: 230, failed: 3, total: 230 },
        },
        subject: "2028's Sync finished with failures",
        body: "312 added, 45 updated and 12 dropped; 8 kept as changed by hand. 3 Countries failed.",
      },
      {
        detail: {
          year: 2029,
          outcome: "failed",
          reason: "licence",
          countries: { done: 40, failed: 0, total: 230 },
        },
        subject: "2029's Sync failed",
        body: "It stopped after 40 of 230 Countries: HolidayAPI refused our licence.",
      },
    ];

    for (const { detail } of outcomes) {
      await announceSyncFinished(request, {
        id: ulid(),
        by,
        counts,
        ...detail,
      });
    }

    await expect(async () => {
      const notifications = (await notificationsFor(email)).map(
        ({ subject, content, data }) => ({
          subject,
          content,
          app: data?.app,
          path: data?.path,
        }),
      );
      expect(notifications).toHaveLength(outcomes.length);
      expect(notifications).toEqual(
        expect.arrayContaining(
          outcomes.map(({ detail, subject, body }) => ({
            subject,
            content: body,
            app: "holidays",
            path: `/sync?year=${detail.year}`,
          })),
        ),
      );
    }).toPass(delivery);
  });
});
