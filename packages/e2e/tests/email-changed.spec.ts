import { randomBytes } from "node:crypto";

import type { APIRequestContext, FrameLocator, Page } from "@playwright/test";

import { deleteSubscribers } from "../../inbox/novu/subscribers.ts";
import { urls } from "../playwright.config";
import { stubUrl } from "../stub/config.ts";
import { e2eNovu } from "../stub/novu.ts";
import { canView, grantAdministrator, revokeAdministrator } from "./fga.ts";
import { appIn } from "./frames";
import { emailsTo } from "./mailpit.ts";
import { choosePreferences, preferencesOf } from "./novu.ts";
import { expect, test } from "./test";

// Settings' `Email changed` end to end, with no AWS (ADR 0031): a hand-made
// one on the stub's Bus reaches Worker's, Account's, the Inbox's and
// Access's real subscriber handlers. Worker and Account move the Owner
// emails as Changes by System; the Inbox moves the User's Novu subscriber,
// in the local Novu, and emails the old address, in Mailpit; Access moves
// an Administrator's tuple, in the local OpenFGA. The test announces it
// itself, for seeded records and Accounts no stub User can confirm a change
// for; `settings.spec.ts` confirms a whole Email change, which Settings
// announces.

/** How long the Event may take to move the records. */
const delivery = { timeout: 10_000 };

/**
 * A seeded Worker who is also a seeded Account's Owner (Worker's and
 * Account's seeds), whom no other spec uses. The e2e databases are reseeded
 * every run, so they start each run on their seeded email.
 */
const robert = {
  workerId: "01KQ3HBZ00885T94C1XW33QN31",
  accountId: "01KJRFX500SHZX7MWT5JRFK92V",
  email: "robertfugui@recipher.co.uk",
};

/** A ULID no other test's Event has. */
function ulid() {
  const crockford = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const random = [...randomBytes(22)].map((byte) => crockford[byte % 32]);
  return `01KH${random.join("")}`;
}

/**
 * Puts Settings' `Email changed` on the stub's Bus, as Settings' sweep and
 * writes would on a stage.
 */
async function announceEmailChanged(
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
          Source: "poc.settings",
          DetailType: "Email changed",
          Detail: JSON.stringify(detail),
        },
      ],
    }),
  });
  expect(response.ok()).toBe(true);
}

/** The newest Change on a record's Changes tab. */
const newestChange = (app: FrameLocator) =>
  app.getByRole("list", { name: "Changes" }).getByRole("listitem").first();

/**
 * Reloads `url` until its newest Change is the Email change by System,
 * moving `field` from the old email to `to`.
 */
async function expectMoved(page: Page, url: string, field: string, to: string) {
  const app = appIn(page);
  await expect(async () => {
    await page.goto(url);
    const change = newestChange(app);
    await expect(change.locator("header")).toHaveText(
      /^Edited\s*System\s*Email change$/,
      { timeout: 1000 },
    );
    await expect(change.getByRole("term")).toHaveText(field);
    await expect(change.getByRole("definition")).toHaveText(
      `${robert.email} → ${to}`,
    );
  }).toPass(delivery);
}

test.describe("Settings' Email changed", () => {
  test("moves a seeded Worker's and Account's Owner email, as Changes by System", async ({
    page,
    request,
  }) => {
    // The same every run, so a retry finds the records moved already.
    const to = "robert.moved@example.com";

    await announceEmailChanged(request, {
      id: ulid(),
      userId: "auth0|robert",
      // As a User might have typed it: Worker and Account match it trimmed
      // and lowercased.
      from: ` ${robert.email.toUpperCase()}`,
      to,
      at: new Date().toISOString(),
    });

    await expectMoved(
      page,
      `${urls.shell}/worker/workers/${robert.workerId}/changes`,
      "Email",
      to,
    );
    await expectMoved(
      page,
      `${urls.shell}/account/accounts/${robert.accountId}/changes`,
      "Owner email",
      to,
    );
  });

  test("moves a User's Notification preferences to their new email in Novu, and emails the old one", async ({
    request,
  }) => {
    // New addresses every run: Mailpit keeps email across runs.
    const run = ulid().toLowerCase();
    const from = `moving-${run}@example.com`;
    const to = `moved-${run}@example.com`;
    await choosePreferences(from, "worker-changed", {
      in_app: false,
      email: true,
    });
    await choosePreferences(from, "account-changed", { email: true });

    try {
      await announceEmailChanged(request, {
        id: ulid(),
        userId: "auth0|moving",
        from,
        to,
        at: new Date().toISOString(),
      });

      await expect(async () => {
        expect(await preferencesOf(to)).toMatchObject({
          "worker-changed": { in_app: false, email: true },
          "account-changed": { in_app: true, email: true },
          "holidays-sync-finished": { in_app: true, email: false },
        });
      }).toPass(delivery);
      await expect(async () => {
        const [email] = await emailsTo(from);
        expect(email?.subject).toBe("Your Pock email changed");
        expect(email?.text).toContain(`from ${from} to ${to}`);
        expect(email?.text).toContain("tell your Administrator");
      }).toPass(delivery);
      // The old subscriber stays, with its preferences.
      expect(await preferencesOf(from)).toMatchObject({
        "worker-changed": { in_app: false, email: true },
      });
    } finally {
      await deleteSubscribers(e2eNovu(), [from, to]);
    }
  });

  test("keeps an Administrator an Administrator, at their new email", async ({
    request,
  }) => {
    // New addresses every run, made an Administrator only here, so no other
    // test's Administrator (alice) moves.
    const run = ulid().toLowerCase();
    const from = `admin-${run}@example.com`;
    const to = `admin-moved-${run}@example.com`;
    await grantAdministrator(from);

    try {
      await announceEmailChanged(request, {
        id: ulid(),
        userId: "auth0|admin",
        from,
        to,
        at: new Date().toISOString(),
      });

      await expect(async () => {
        expect(await canView(to, "access")).toBe(true);
      }).toPass(delivery);
      expect(await canView(from, "access")).toBe(false);
    } finally {
      await revokeAdministrator(from, to);
    }
  });
});
