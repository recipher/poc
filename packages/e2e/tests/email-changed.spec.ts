import { randomBytes } from "node:crypto";

import type { APIRequestContext, FrameLocator, Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { stubUrl } from "../stub/config.ts";
import { appIn } from "./frames";
import { expect, test } from "./test";

// Settings' `Email changed` end to end, with no AWS (ADR 0031): a hand-made
// one on the stub's Bus reaches Worker's and Account's real subscriber
// handlers, which move the Owner emails as Changes by System. Settings
// doesn't announce it yet, so the test does.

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
});
