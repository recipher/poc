import { randomBytes } from "node:crypto";

import { databaseConnection } from "@poc/auth/core/connection";
import type { Browser, FrameLocator, Page } from "@playwright/test";

import { deleteSubscribers } from "../../inbox/novu/subscribers.ts";
import { isolatedSettingsUrl, urls } from "../playwright.config";
import { clients, stubUrl, type UserName } from "../stub/config.ts";
import { e2eNovu } from "../stub/novu.ts";
import { choose, chooseCountry, pickDate } from "./forms";
import { appIn, apps, bridged, frameUrl, open } from "./frames";
import { emailsTo } from "./mailpit";
import {
  choosePreferences,
  emailStepsFor,
  inAppStepsFor,
  notificationsFor,
  preferencesOf,
} from "./novu";
import { expect, signInAtStub, test, user } from "./test";
import { novuDelivery, within } from "./timeouts.ts";

const alice = user("alice");
const large = { width: 1280, height: 800 };
const small = { width: 390, height: 844 };

// The system's theme, so the Shell's toggle starts on light.
test.use({ colorScheme: "light" });

/** Settings' Sections, in its App header, in the page or frame showing it. */
function sections(page: Page | FrameLocator) {
  return page.getByRole("navigation", { name: "Sections" });
}

/** My Information, as any page or frame shows it, with alice's details. */
async function expectMyInformation(page: Page | FrameLocator) {
  const info = page.getByRole("region", { name: "My Information" });
  await expect(
    info.getByRole("heading", { name: "My Information" }),
  ).toBeVisible();
  await expect(info.getByText(alice.name, { exact: true })).toBeVisible();
  await expect(info.getByText(alice.email, { exact: true })).toBeVisible();
  await expect(
    sections(page).getByRole("link", { name: "My Information" }),
  ).toHaveAttribute("aria-current", "page");
}

test.describe("Settings in the Shell", () => {
  test("opens on My Information from the user menu, titled Settings, with nothing in the sidebar selected", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    await page.goto(`${urls.shell}/home`);
    await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);
    const menu = page.getByRole("menu");

    await open(
      page.locator("header").getByRole("button", { name: alice.name }),
      menu,
    );
    await menu.getByRole("menuitem", { name: "Settings" }).click();

    await expect(page).toHaveURL(`${urls.shell}/settings/info`);
    await expectMyInformation(appIn(page));
    await expect(page).toHaveTitle("Settings");
    await expect(
      apps(page).getByRole("link", { name: "Settings" }),
    ).toHaveCount(0);
    for (const link of await apps(page).getByRole("link").all()) {
      await expect(link).not.toHaveAttribute("aria-current");
    }
  });

  test("opens from the small screens' sheet too", async ({ page }) => {
    await page.setViewportSize(small);
    await page.goto(`${urls.shell}/home`);
    await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);
    const sheet = page.getByRole("dialog");

    await open(
      page
        .locator("header")
        .getByRole("button", { name: `Account: ${alice.name}` }),
      sheet,
    );
    await sheet.getByRole("link", { name: "Settings" }).click();

    await expect(page).toHaveURL(`${urls.shell}/settings/info`);
    await expectMyInformation(appIn(page));
    await expect(sheet).toBeHidden();
  });

  test("keeps each Section at its own address, across a reload", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/settings/info`);
    await expectMyInformation(appIn(page));

    await sections(appIn(page)).getByRole("link", { name: "Password" }).click();

    await expect(page).toHaveURL(`${urls.shell}/settings/password`);
    await expect(
      appIn(page).getByRole("heading", { name: "Password" }),
    ).toBeVisible();
    await page.reload();
    await expect(
      sections(appIn(page)).getByRole("link", { name: "Password" }),
    ).toHaveAttribute("aria-current", "page");
    await expect
      .poll(() => frameUrl(page, urls.settings))
      .toBe(`${urls.settings}/password`);
  });

  test("follows the Shell's theme", async ({ page }) => {
    await page.goto(`${urls.shell}/settings`);
    const app = appIn(page);
    await expectMyInformation(app);
    await expect(app.locator("html")).not.toHaveClass(/\bdark\b/);

    await expect(async () => {
      await page
        .locator("header")
        .getByRole("button", { name: "Switch to dark theme" })
        .click({ timeout: 1000 });
      await expect(app.locator("html")).toHaveClass(/\bdark\b/, {
        timeout: 1000,
      });
    }).toPass();
  });

  test("shows itself inside the Shell at its Own URL", async ({ page }) => {
    await page.goto(`${urls.settings}/`);

    await expectMyInformation(bridged(page).app);
    await expect(page).toHaveURL(`${urls.settings}/info`);
  });
});

test.describe("the Password Section", () => {
  // Bob, whom no other test here asks a link for: the wait is per User, in
  // Settings' e2e database, which every run makes afresh.
  test.use({ user: "bob" });
  const bob = user("bob");

  test("asks Auth0 to email a link to set a new password, then waits, across a reload", async ({
    page,
    request,
  }) => {
    await page.goto(`${urls.shell}/settings/password`);
    const app = appIn(page);
    const sendLink = app.getByRole("button", { name: "Send link" });
    await expect(
      app.getByText(
        `We’ll email a link to set a new password to ${bob.email}.`,
      ),
    ).toBeVisible();

    await sendLink.click();

    await expect(app.getByText("Sent: check your email")).toBeVisible();
    await expect(sendLink).toBeDisabled();
    const asked = await request.get(`${stubUrl}/__test/password-emails`);
    expect(await asked.json()).toContainEqual({
      client_id: clients.settings.clientId,
      email: bob.email,
      connection: databaseConnection,
    });

    await page.reload();
    await expect(appIn(page).getByText("Sent: check your email")).toBeVisible();
    await expect(
      appIn(page).getByRole("button", { name: "Send link" }),
    ).toBeDisabled();
  });
});

test.describe("Settings in Isolation", () => {
  test("shows My Information itself, inside the navigation and header, not a Bridge", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    const response = await page.goto(`${isolatedSettingsUrl}/`);

    await expectMyInformation(page);
    await expect(page).toHaveURL(`${isolatedSettingsUrl}/info`);
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(apps(page)).toBeVisible();
    expect(response?.headers()["content-security-policy"]).toBe(
      "frame-ancestors 'none'",
    );
  });

  test("leads the user menu's Settings to its own `/`", async ({ page }) => {
    await page.setViewportSize(large);
    await page.goto(`${isolatedSettingsUrl}/password`);
    await expect(page.getByRole("heading", { name: "Password" })).toBeVisible();
    const menu = page.getByRole("menu");

    await open(
      page.locator("header").getByRole("button", { name: alice.name }),
      menu,
    );
    await menu.getByRole("menuitem", { name: "Settings" }).click();

    await expect(page).toHaveURL(`${isolatedSettingsUrl}/info`);
    await expectMyInformation(page);
  });
});

/** A name no seeded or other test's record has. */
function unique(name: string) {
  return `${name} ${randomBytes(4).toString("hex")}`;
}

/** Saves the Worker's form, then waits for the Worker's page it goes to. */
async function saveWorker(app: FrameLocator, name: string) {
  await app.getByRole("button", { name: "Save" }).click();
  await expect(
    app
      .getByRole("region", { name: "Selected worker" })
      .getByRole("heading", { name }),
  ).toBeVisible();
}

/** Does `act` in a page of `author`'s own, signed in at the stub. */
async function asAuthor(
  browser: Browser,
  author: UserName,
  act: (page: Page) => Promise<void>,
) {
  const context = await browser.newContext();
  await signInAtStub(context, author);
  await act(await context.newPage());
  await context.close();
}

/**
 * Makes `owner` a new Worker's Owner, as alice, returning its Shell URL. If
 * `account` is given, the Worker works for the Account of that name, once
 * Worker's Copy has it.
 */
async function addWorkerFor(
  browser: Browser,
  name: string,
  owner: string,
  account?: string,
) {
  let workerUrl = "";
  await asAuthor(browser, "alice", async (alices) => {
    const form = appIn(alices);
    if (account) {
      const option = form.getByRole("option", { name: account, exact: true });
      await expect(async () => {
        await alices.goto(`${urls.shell}/worker/workers/new`);
        await form.getByRole("combobox", { name: "Account" }).click();
        await expect(option).toBeVisible({ timeout: 1000 });
      }).toPass(novuDelivery);
      await option.click();
    } else {
      await alices.goto(`${urls.shell}/worker/workers/new`);
    }
    await form.getByRole("textbox", { name: "Name" }).fill(name);
    await form.getByRole("textbox", { name: "Role" }).fill("Site supervisor");
    await form.getByRole("textbox", { name: "Location" }).fill("Porto");
    await choose(form, "Status", "Active");
    await chooseCountry(form, "Portugal");
    await form.getByRole("textbox", { name: "Email" }).fill(owner);
    await pickDate(form, "Start date", "2026-02-01");
    await saveWorker(form, name);
    workerUrl = alices.url();
  });
  return workerUrl;
}

/**
 * Makes `owner` a new Account's Owner, as alice, so FGA lets them see
 * Account and Worker (ADR 0036), and so their Notification rows, returning
 * its Shell URL.
 */
async function addAccountFor(browser: Browser, name: string, owner: string) {
  let accountUrl = "";
  await asAuthor(browser, "alice", async (alices) => {
    const form = appIn(alices);
    await alices.goto(`${urls.shell}/account/accounts/new`);
    await form.getByRole("textbox", { name: "Name" }).fill(name);
    await form.getByRole("textbox", { name: "Owner email" }).fill(owner);
    await choose(form, "Plan", "Team");
    await choose(form, "Status", "Active");
    await chooseCountry(form, "Portugal");
    await pickDate(form, "Customer since", "2026-01-15");
    await form.getByRole("spinbutton", { name: "Seats" }).fill("12");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(
      form
        .getByRole("region", { name: "Selected account" })
        .getByRole("heading", { name }),
    ).toBeVisible();
    accountUrl = alices.url();
  });
  return accountUrl;
}

/**
 * Opens the Notifications Section once its Worker row shows: FGA's check cache
 * (10 s) may still hold that the User sees no App.
 */
async function openNotificationsTab(page: Page) {
  await expect(async () => {
    await page.goto(`${urls.shell}/settings/notifications`);
    await expect(
      appIn(page).getByRole("switch", { name: "Worker: In-app" }),
    ).toBeVisible({ timeout: 2000 });
  }).toPass(within(20_000));
}

/** Changes the Worker at `workerUrl`'s Role to `role`, as alice. */
async function changeRole(
  browser: Browser,
  workerUrl: string,
  name: string,
  role: string,
) {
  await asAuthor(browser, "alice", async (alices) => {
    const form = appIn(alices);
    await alices.goto(workerUrl);
    await form.getByRole("link", { name: "Edit" }).click();
    await expect(alices).toHaveURL(`${workerUrl}/edit`);
    await form.getByRole("textbox", { name: "Role" }).fill(role);
    await saveWorker(form, name);
    // Saved: back on the Worker's page, which the edit page's heading
    // doesn't show.
    await expect(alices).toHaveURL(workerUrl);
  });
}

test.describe("Email Notifications", () => {
  // Erin, whom only this test signs in, tells anything or makes a Worker's
  // Owner, so her emails and preferences are its own.
  test.use({ user: "erin" });

  test("turning Email on for Worker emails a Worker's Change, to Mailpit, with its subject and a link to its Shell URL, and turning it off stops it", async ({
    page,
    browser,
  }) => {
    const erin = user("erin");
    const name = unique("Ezra Email");
    const app = appIn(page);
    const worker = app.getByRole("switch", { name: "Worker: Email" });
    const saved = app.getByRole("status");
    /** Erin's emails about the Worker. */
    const emails = async () =>
      (await emailsTo(erin.email)).filter(({ subject }) => subject === name);
    /** The email steps of the triggers about the Worker. */
    const steps = async () =>
      (await emailStepsFor(erin.email)).filter(
        ({ subject }) => subject === name,
      );

    // Alice makes Erin an Account's Owner, so she sees Worker's and
    // Account's rows (ADR 0036). Account's Email is off, so it emails nothing.
    await addAccountFor(browser, unique("Erin's Ltd"), erin.email);

    // Email is off until she chooses, In-app on.
    await openNotificationsTab(page);
    await expect(worker).toBeEnabled(novuDelivery);
    await expect(worker).not.toBeChecked();
    await expect(
      app.getByRole("switch", { name: "Worker: In-app" }),
    ).toBeChecked();
    await expect(
      app.getByRole("switch", { name: "Account: Email" }),
    ).not.toBeChecked();

    await worker.click();
    await expect(saved).toHaveText("Saved");
    await expect(worker).toBeChecked();

    // Alice makes Erin a Worker's Owner: she's emailed, with a link to the
    // Worker's Details in the Shell.
    const workerUrl = await addWorkerFor(browser, name, erin.email);
    await expect(async () => {
      expect(await emails()).toEqual([
        expect.objectContaining({
          to: [erin.email],
          text: expect.stringContaining("Alice Martin added you as a Worker."),
          links: expect.arrayContaining([workerUrl]),
        }),
      ]);
    }).toPass(novuDelivery);

    // Still on after a reload: it's saved in Novu. Erin turns it off.
    await page.reload();
    await expect(worker).toBeEnabled(novuDelivery);
    await expect(worker).toBeChecked();
    await worker.click();
    await expect(saved).toHaveText("Saved");
    await expect(worker).not.toBeChecked();

    // Alice changes the Worker's Role: Novu has the trigger, but the
    // preference filters its email step out, so no second email comes.
    await changeRole(browser, workerUrl, name, "Site lead");
    await expect(async () => {
      expect(await steps()).toEqual([
        expect.objectContaining({
          status: "canceled",
          details: expect.arrayContaining([
            "Step filtered by subscriber workflow preferences",
          ]),
        }),
        expect.objectContaining({ status: "completed" }),
      ]);
    }).toPass(novuDelivery);
    expect(await emails()).toHaveLength(1);
  });
});

test.describe("Notification preferences", () => {
  // Dana, whom only this test signs in, tells anything or makes a Worker's
  // Owner, so her Notifications and preferences are its own.
  test.use({ user: "dana" });

  test("turning In-app off for Worker stops a Worker's Change telling the User, and turning it on again starts it", async ({
    page,
    browser,
  }) => {
    const dana = user("dana");
    const name = unique("Petra Prefs");
    const app = appIn(page);
    const worker = app.getByRole("switch", { name: "Worker: In-app" });
    const saved = app.getByRole("status");

    // Alice makes Dana an Account's Owner, so FGA lets her see Worker and
    // Account, Legal Entities (ADR 0062), and Time, which whoever views
    // Worker views (ADR 0036). She has their rows only, enabled once her preferences load, In-app on
    // until she chooses.
    await addAccountFor(browser, unique("Dana's Ltd"), dana.email);
    await openNotificationsTab(page);
    await expect(worker).toBeEnabled(novuDelivery);
    await expect(worker).toBeChecked();
    await expect(
      app.getByRole("switch", { name: "Account: In-app" }),
    ).toBeChecked();
    await expect(
      app.getByRole("switch", { name: "Time: In-app" }),
    ).toBeChecked();
    await expect(
      app.getByRole("switch", { name: "Legal Entities: In-app" }),
    ).toBeChecked();
    await expect(app.getByRole("switch")).toHaveCount(8);

    await worker.click();
    await expect(saved).toHaveText("Saved");
    await expect(worker).not.toBeChecked();

    // Alice makes Dana a Worker's Owner, by giving it her email: Novu has
    // the trigger, but the preference filters its in-app step out.
    const workerUrl = await addWorkerFor(browser, name, dana.email);
    await expect(async () => {
      expect(
        (await inAppStepsFor(dana.email)).filter(
          (step) => step.subject === name,
        ),
      ).toEqual([
        expect.objectContaining({
          status: "canceled",
          details: expect.arrayContaining([
            "Step filtered by subscriber workflow preferences",
          ]),
        }),
      ]);
    }).toPass(novuDelivery);
    expect(
      (await notificationsFor(dana.email)).filter(
        (message) => message.subject === name,
      ),
    ).toEqual([]);

    // Still off after a reload: it's saved in Novu. Dana turns it on again.
    await page.reload();
    await expect(worker).toBeEnabled(novuDelivery);
    await expect(worker).not.toBeChecked();
    await worker.click();
    await expect(saved).toHaveText("Saved");
    await expect(worker).toBeChecked();

    // Alice changes the Worker's Role: this one tells Dana.
    await changeRole(browser, workerUrl, name, "Site lead");
    await expect(async () => {
      expect(
        (await notificationsFor(dana.email)).filter(
          (message) => message.subject === name,
        ),
      ).toEqual([
        expect.objectContaining({
          content: expect.stringMatching(/^Alice Martin changed your /),
        }),
      ]);
    }).toPass(novuDelivery);
  });
});

test.describe("the Email change", () => {
  // Frank, the stub's throwaway User for it, whom no other test signs in:
  // the stub's flag turns the Email change on for him alone (ADR 0031).
  test.use({ user: "frank" });

  test("signs in again, then emails the new address a link to confirm it, and shows the change pending", async ({
    page,
  }) => {
    // Mailpit keeps email across runs: a new address each run.
    const newEmail = `frank.${randomBytes(4).toString("hex")}@example.com`;
    const app = appIn(page);
    const info = app.getByRole("region", { name: "My Information" });
    await page.goto(`${urls.shell}/settings/info`);

    await info.getByRole("button", { name: "Change email" }).click();
    const form = info.getByRole("form", { name: "Change email" });
    await form.getByRole("textbox", { name: "New email" }).fill(newEmail);
    await form.getByRole("button", { name: "Send link" }).click();

    // Signed in by the stub a moment ago, but Auth0 says when only when
    // asked to sign in again: so the whole window does, at the stub's form.
    await expect(
      page.getByRole("heading", { name: "Sign in as…" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Frank Moss" }).click();

    // Back at the form, in the Shell, with the address typed.
    await expect(page).toHaveURL(
      `${urls.shell}/settings/info?${new URLSearchParams({ email: newEmail })}`,
    );
    await expect(form.getByRole("textbox", { name: "New email" })).toHaveValue(
      newEmail,
    );
    await form.getByRole("button", { name: "Send link" }).click();

    await expect(app.getByRole("status")).toHaveText(
      `We've sent a link to ${newEmail}. Follow it within 24 hours to change your email.`,
    );
    await expect(
      info.getByRole("group", { name: "Pending email change" }),
    ).toContainText(newEmail);
    // Nothing has changed yet.
    await expect(info.getByText(user("frank").email)).toBeVisible();

    await expect(async () => {
      const [email] = await emailsTo(newEmail);
      expect(email).toMatchObject({
        subject: "Confirm your new email for Pock",
        to: [newEmail],
      });
      expect(email.links).toContainEqual(
        expect.stringMatching(
          new RegExp(
            `^${urls.shell.replaceAll(".", "\\.")}/settings/info/confirm-email\\?token=[\\w-]{43}$`,
          ),
        ),
      );
    }).toPass(novuDelivery);
  });
});

/**
 * Starts an Email change to `newEmail` on My Information in `page`, signed
 * in as `who`: signs in again at the stub's form first, as Auth0 says when
 * the User signed in only then.
 */
async function startEmailChange(page: Page, who: UserName, newEmail: string) {
  const app = appIn(page);
  const info = app.getByRole("region", { name: "My Information" });
  await page.goto(`${urls.shell}/settings/info`);
  await info.getByRole("button", { name: "Change email" }).click();
  const form = info.getByRole("form", { name: "Change email" });
  await form.getByRole("textbox", { name: "New email" }).fill(newEmail);
  await form.getByRole("button", { name: "Send link" }).click();
  // At the stub's form: till then, the name is the Shell's user menu's.
  await expect(
    page.getByRole("heading", { name: "Sign in as…" }),
  ).toBeVisible();
  await page.getByRole("button", { name: user(who).name }).click();
  await expect(form.getByRole("textbox", { name: "New email" })).toHaveValue(
    newEmail,
  );
  await form.getByRole("button", { name: "Send link" }).click();
  await expect(app.getByRole("status")).toHaveText(/^We've sent a link to /);
}

/** The confirmation link emailed to `newEmail`, once it's in Mailpit. */
async function confirmationLink(newEmail: string) {
  let link: string | undefined;
  await expect(async () => {
    const [email] = await emailsTo(newEmail);
    link = email?.links.find((each) =>
      each.startsWith(`${urls.shell}/settings/info/confirm-email?token=`),
    );
    expect(link).toBeDefined();
  }).toPass(novuDelivery);
  return link!;
}

test.describe("confirming an Email change", () => {
  // Gina, the stub's other throwaway User for it, whom only this test signs
  // in or makes an Owner. Confirming changes her email at the stub for the
  // run, so the test puts it back, before and after.
  test.use({ user: "gina" });
  const gina = user("gina");

  test.beforeEach(async ({ request }) => {
    await request.post(`${stubUrl}/__test/reset-email`, {
      data: { user: "gina" },
    });
  });

  test.afterEach(async ({ request }) => {
    await request.post(`${stubUrl}/__test/reset-email`, {
      data: { user: "gina" },
    });
  });

  test("moves the User to their new email: signed out, they sign in with it to find their Worker record, Changes by System, and preferences on it, and their old address is told", async ({
    page,
    browser,
  }) => {
    // Mailpit keeps email across runs: a new address each run.
    const newEmail = `gina.${randomBytes(4).toString("hex")}@example.com`;
    const name = unique("Gina Ford");
    try {
      // Gina owns a Worker, and has chosen her Notification preferences.
      const workerUrl = await addWorkerFor(browser, name, gina.email);
      await choosePreferences(gina.email, "worker-changed", {
        in_app: false,
        email: true,
      });

      await startEmailChange(page, "gina", newEmail);
      const link = await confirmationLink(newEmail);

      // She follows the link in a browser that isn't signed in: she signs
      // in, and lands back on it.
      const context = await browser.newContext();
      const elsewhere = await context.newPage();
      await elsewhere.goto(link);
      await expect(
        elsewhere.getByRole("heading", { name: "Sign in as…" }),
      ).toBeVisible();
      await elsewhere.getByRole("button", { name: gina.name }).click();
      await expect(elsewhere).toHaveURL(link);
      const confirmation = appIn(elsewhere).getByRole("region", {
        name: "Confirm your new email",
      });
      await expect(confirmation).toContainText(
        `from ${gina.email} to ${newEmail}`,
      );
      await expect(confirmation.getByRole("note")).toContainText(
        `Your Notifications so far stay with ${gina.email}`,
      );

      // Confirmed, she's signed out: the whole window is at sign-in.
      await confirmation
        .getByRole("button", { name: "Confirm new email" })
        .click();
      await expect(elsewhere).toHaveURL((url) => url.href.startsWith(stubUrl));
      await expect(
        elsewhere.getByRole("heading", { name: "Sign in as…" }),
      ).toBeVisible();

      // She signs in again, now with her new email.
      await elsewhere.getByRole("button", { name: gina.name }).click();
      await elsewhere.goto(`${urls.shell}/settings/info`);
      const info = appIn(elsewhere).getByRole("region", {
        name: "My Information",
      });
      await expect(info.getByText(newEmail, { exact: true })).toBeVisible();

      // Her Worker record moved to it, as a Change by System.
      const app = appIn(elsewhere);
      await expect(async () => {
        await elsewhere.goto(`${workerUrl}/changes`);
        const change = app
          .getByRole("list", { name: "Changes" })
          .getByRole("listitem")
          .first();
        await expect(change.locator("header")).toHaveText(
          /^Edited\s*System\s*Email change$/,
          { timeout: 1000 },
        );
        await expect(change.getByRole("definition")).toHaveText(
          `${gina.email} → ${newEmail}`,
        );
      }).toPass(novuDelivery);

      // Her Notification preferences moved with her.
      await expect(async () => {
        expect(await preferencesOf(newEmail)).toMatchObject({
          "worker-changed": { in_app: false, email: true },
        });
      }).toPass(novuDelivery);

      // And her old address was told.
      await expect(async () => {
        const told = (await emailsTo(gina.email)).find(
          ({ subject, text }) =>
            subject === "Your Pock email changed" &&
            text.includes(`to ${newEmail}`),
        );
        expect(told).toBeDefined();
      }).toPass(novuDelivery);
      await context.close();
    } finally {
      await deleteSubscribers(e2eNovu(), [newEmail]);
    }
  });
});

/**
 * Reloads the Changes tab of the record at `url` in `page` until its newest
 * Change is the Email change by System, from `from` to `to`.
 */
async function expectMovedBySystem(
  page: Page,
  url: string,
  from: string,
  to: string,
) {
  const app = appIn(page);
  await expect(async () => {
    await page.goto(`${url}/changes`);
    const change = app
      .getByRole("list", { name: "Changes" })
      .getByRole("listitem")
      .first();
    await expect(change.locator("header")).toHaveText(
      /^Edited\s*System\s*Email change$/,
      { timeout: 1000 },
    );
    await expect(change.getByRole("definition")).toHaveText(`${from} → ${to}`);
  }).toPass(novuDelivery);
}

/**
 * Changes the Owner email of the record at `url` to `email` in `page`,
 * choosing `change` when asked who it is, and returns the toast the save
 * shows. `field` is the form's Owner email: an Account's "Owner email", a
 * Worker's "Email". Reloads until the form shows, since FGA's check cache
 * (10 s) may still hold that the User may not edit the record.
 */
async function changeOwnerEmail(
  page: Page,
  url: string,
  email: string,
  change: "New Owner" | "Same person",
  field = "Owner email",
) {
  const app = appIn(page);
  const textbox = app.getByRole("textbox", { name: field, exact: true });
  await expect(async () => {
    await page.goto(`${url}/edit`);
    await expect(textbox).toBeEditable({ timeout: 1000 });
  }).toPass(novuDelivery);
  await textbox.fill(email);
  await app.getByRole("button", { name: "Save" }).click();
  await app
    .getByRole("dialog", { name: "New Owner or the same person?" })
    .getByRole("button", { name: change })
    .click();
  const toast = app.getByRole("status");
  await expect(toast).toContainText("Saved");
  return toast;
}

test.describe("an Email change someone asked for", () => {
  // Ivy, the stub's third throwaway User for it, whom only this test signs
  // in or makes an Owner. Confirming changes her email at the stub for the
  // run, so the test puts it back, before and after.
  test.use({ user: "ivy" });
  const ivy = user("ivy");

  test.beforeEach(async ({ request }) => {
    await request.post(`${stubUrl}/__test/reset-email`, {
      data: { user: "ivy" },
    });
  });

  test.afterEach(async ({ request }) => {
    await request.post(`${stubUrl}/__test/reset-email`, {
      data: { user: "ivy" },
    });
  });

  test("an Administrator asks from the Owner's Account: the link and the notice name who asked, and once the User confirms, their Worker and Account move", async ({
    page,
    browser,
  }) => {
    // Mailpit keeps email across runs: a new address each run.
    const newEmail = `ivy.${randomBytes(4).toString("hex")}@example.com`;
    try {
      // Ivy owns a Worker and an Account.
      const workerUrl = await addWorkerFor(
        browser,
        unique("Ivy Lane"),
        ivy.email,
      );
      const accountUrl = await addAccountFor(
        browser,
        unique("Ivy's Ltd"),
        ivy.email,
      );

      // Alice changes the Account's Owner email, and says it's the Same
      // person: the Account keeps Ivy's email until she confirms.
      await asAuthor(browser, "alice", async (alices) => {
        const toast = await changeOwnerEmail(
          alices,
          accountUrl,
          newEmail,
          "Same person",
        );
        await expect(toast).toContainText(
          `A link was sent to ${newEmail}: their email changes once they confirm it.`,
        );
        await expect(
          appIn(alices).getByText(`Owned by ${ivy.email}`),
        ).toBeVisible();
      });

      // The link goes to the new address, naming alice; the old one is told.
      const link = await confirmationLink(newEmail);
      const [confirmation] = await emailsTo(newEmail);
      expect(confirmation.text).toContain(
        `${alice.name} asked to change your Pock email to this address.`,
      );
      await expect(async () => {
        const told = (await emailsTo(ivy.email)).find(
          ({ subject, text }) =>
            subject === "Someone asked to change your Pock email" &&
            text.includes(newEmail),
        );
        expect(told?.text).toContain(`${alice.name} asked to change`);
      }).toPass(novuDelivery);

      // Ivy's Settings shows the pending change, and who asked.
      await page.goto(`${urls.shell}/settings/info`);
      const pending = appIn(page)
        .getByRole("region", { name: "My Information" })
        .getByRole("group", { name: "Pending email change" });
      await expect(pending).toContainText(
        `${alice.name} asked to change your email to ${newEmail}.`,
      );

      // Signed in as herself, she confirms, and is signed out.
      await page.goto(link);
      await appIn(page)
        .getByRole("region", { name: "Confirm your new email" })
        .getByRole("button", { name: "Confirm new email" })
        .click();
      await expect(
        page.getByRole("heading", { name: "Sign in as…" }),
      ).toBeVisible();
      await page.getByRole("button", { name: ivy.name }).click();

      // Her Worker and Account moved to the new email, as Changes by System.
      await expectMovedBySystem(page, workerUrl, ivy.email, newEmail);
      await expectMovedBySystem(page, accountUrl, ivy.email, newEmail);
    } finally {
      await deleteSubscribers(e2eNovu(), [newEmail]);
    }
  });
});

test.describe("an Email change Settings refuses", () => {
  // Lena, the stub's fifth throwaway User for the Email change, whom only
  // this test signs in or makes an Owner.
  test.use({ user: "lena" });
  const lena = user("lena");

  test("refuses one to an email another User has: whoever asked gets a Notification saying so, and the record and both Users are as they were", async ({
    page,
    browser,
  }) => {
    const bob = user("bob");
    const accountUrl = await addAccountFor(
      browser,
      unique("Lena's Ltd"),
      lena.email,
    );

    // Alice says Lena, the Account's Owner, is now at bob's email.
    await asAuthor(browser, "alice", async (alices) => {
      await changeOwnerEmail(alices, accountUrl, bob.email, "Same person");
    });

    // Alice is told why, opening the Account she asked from.
    await expect(async () => {
      const told = (await notificationsFor(alice.email)).find(
        ({ subject }) => subject === `${lena.email}’s email wasn’t changed`,
      );
      expect(told?.content).toBe(
        `Another User already has ${bob.email}, so nothing changed. If ${bob.email} is someone else taking over, choose New Owner.`,
      );
      expect(told?.data).toMatchObject({
        app: "account",
        path: `/accounts/${accountUrl.split("/").at(-1)}`,
      });
    }).toPass(novuDelivery);

    // Lena has no pending change, and her email is her own.
    await page.goto(`${urls.shell}/settings/info`);
    const info = appIn(page).getByRole("region", { name: "My Information" });
    await expect(info.getByText(lena.email, { exact: true })).toBeVisible();
    await expect(
      info.getByRole("group", { name: "Pending email change" }),
    ).toHaveCount(0);

    // Neither address was emailed about it.
    expect(
      (await emailsTo(bob.email)).filter(({ text }) =>
        text.includes(lena.email),
      ),
    ).toEqual([]);
    expect(
      (await emailsTo(lena.email)).filter(({ text }) =>
        text.includes(bob.email),
      ),
    ).toEqual([]);

    // The Account's Owner is still Lena, with no Change since it was added.
    await page.goto(`${accountUrl}/changes`);
    const changes = appIn(page)
      .getByRole("list", { name: "Changes" })
      .getByRole("listitem");
    await expect(changes).toHaveCount(1);
    await expect(changes.first().locator("header")).toHaveText(/^Added/);
  });
});

test.describe("a New Owner", () => {
  // Kit, the stub's fourth throwaway User for the Email change, whom only
  // this test signs in or makes an Owner.
  test.use({ user: "kit" });
  const kit = user("kit");

  test("makes the new email the Account's Owner, and leaves the old User alone", async ({
    page,
    browser,
  }) => {
    // Mailpit keeps email across runs: a new address each run.
    const newEmail = `kit.${randomBytes(4).toString("hex")}@example.com`;
    const name = unique("Kit's Ltd");
    try {
      const accountUrl = await addAccountFor(browser, name, kit.email);

      await asAuthor(browser, "alice", async (alices) => {
        const toast = await changeOwnerEmail(
          alices,
          accountUrl,
          newEmail,
          "New Owner",
        );
        await expect(toast).toHaveText(`Saved ${name}`);
        await expect(
          appIn(alices).getByText(`Owned by ${newEmail}`),
        ).toBeVisible();
      });

      // Kit keeps her email, with no change pending, and no link was sent.
      await page.goto(`${urls.shell}/settings/info`);
      const info = appIn(page).getByRole("region", { name: "My Information" });
      await expect(info.getByText(kit.email, { exact: true })).toBeVisible();
      await expect(
        info.getByRole("group", { name: "Pending email change" }),
      ).toHaveCount(0);
      const sent = await emailsTo(newEmail);
      expect(
        sent
          .flatMap(({ links }) => links)
          .filter((link) => link.includes("/settings/info/confirm-email")),
      ).toEqual([]);
    } finally {
      await deleteSubscribers(e2eNovu(), [newEmail]);
    }
  });
});

test.describe("an Email change an Account Owner asked for", () => {
  // Nell, the stub's sixth throwaway User for the Email change, a Worker of
  // otto's Account, whom only this test signs in or makes an Owner.
  // Confirming changes her email at the stub for the run, so the test puts
  // it back, before and after.
  test.use({ user: "nell" });
  const nell = user("nell");
  const otto = user("otto");

  test.beforeEach(async ({ request }) => {
    await request.post(`${stubUrl}/__test/reset-email`, {
      data: { user: "nell" },
    });
  });

  test.afterEach(async ({ request }) => {
    await request.post(`${stubUrl}/__test/reset-email`, {
      data: { user: "nell" },
    });
  });

  test("the Owner of a Worker's Account asks from the Worker, and once the Worker confirms, the Worker moves", async ({
    page,
    browser,
  }) => {
    // Mailpit keeps email across runs: a new address each run.
    const newEmail = `nell.${randomBytes(4).toString("hex")}@example.com`;
    const name = unique("Nell Hart");
    try {
      // Otto owns an Account, and Nell works for it.
      const account = unique("Otto's Ltd");
      await addAccountFor(browser, account, otto.email);
      const workerUrl = await addWorkerFor(browser, name, nell.email, account);

      // Otto changes Nell's email, and says it's the Same person: the
      // Worker keeps her email until she confirms.
      await asAuthor(browser, "otto", async (ottos) => {
        const toast = await changeOwnerEmail(
          ottos,
          workerUrl,
          newEmail,
          "Same person",
          "Email",
        );
        await expect(toast).toHaveText(
          `Saved ${name}. A link was sent to ${newEmail}: their email changes once they confirm it.`,
        );
        // Otto's one Worker: its page is her profile, not the list's.
        await expect(
          appIn(ottos).getByRole("link", { name: nell.email }),
        ).toBeVisible();
      });

      // The link goes to the new address, naming otto.
      const link = await confirmationLink(newEmail);
      const [confirmation] = await emailsTo(newEmail);
      expect(confirmation.text).toContain(
        `${otto.name} asked to change your Pock email to this address.`,
      );

      // Signed in as herself, she confirms, and is signed out.
      await page.goto(link);
      await appIn(page)
        .getByRole("region", { name: "Confirm your new email" })
        .getByRole("button", { name: "Confirm new email" })
        .click();
      await expect(
        page.getByRole("heading", { name: "Sign in as…" }),
      ).toBeVisible();
      await page.getByRole("button", { name: nell.name }).click();

      // Her Worker moved to the new email, as a Change by System.
      await expectMovedBySystem(page, workerUrl, nell.email, newEmail);
    } finally {
      await deleteSubscribers(e2eNovu(), [newEmail]);
    }
  });
});
