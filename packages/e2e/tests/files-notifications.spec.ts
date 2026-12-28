import { randomBytes } from "node:crypto";

import type { APIRequestContext } from "@playwright/test";

import { deleteSubscribers } from "../../inbox/novu/subscribers.ts";
import { urls } from "../playwright.config";
import { stubUrl } from "../stub/config.ts";
import { e2eNovu } from "../stub/novu.ts";
import { joinPayrollProvider } from "./fga.ts";
import { emailsTo } from "./mailpit.ts";
import {
  choosePreferences,
  emailStepsFor,
  notificationsFor,
  preferencesOf,
} from "./novu.ts";
import { expect, test } from "./test";
import { novuDelivery } from "./timeouts.ts";

// Files' Events through the Inbox's real subscriber handler, the local
// OpenFGA and the local Novu (ADR 0116). Files, an External App, doesn't run
// in this suite, so the test announces them itself, for a Payroll provider
// and people no other test has.

/** A ULID no other test's Event has. */
function ulid() {
  const crockford = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const random = [...randomBytes(22)].map((byte) => crockford[byte % 32]);
  return `01KH${random.join("")}`;
}

/** Puts an Event about two files sent to `provider` on the stub's Bus. */
async function announce(
  request: APIRequestContext,
  detailType: string,
  provider: { id: string; name: string },
  more: Record<string, unknown> = {},
) {
  const detail = {
    id: ulid(),
    by: { id: "system", name: "System", email: "" },
    transferId: ulid(),
    transfer: {
      direction: "out",
      counterparty: { type: "payroll_provider", ...provider },
      operationsTeam: { id: ulid(), name: "UK Operations" },
      legalEntity: null,
      fileRequestId: null,
      fileCount: 2,
      status: "available",
      sentAt: new Date().toISOString(),
      expiresOn: "2099-01-04",
    },
    ...more,
  };
  const response = await request.post(stubUrl, {
    headers: {
      "X-Amz-Target": "AWSEvents.PutEvents",
      "Content-Type": "application/x-amz-json-1.1",
    },
    data: JSON.stringify({
      Entries: [
        {
          EventBusName: "poc-e2e-Bus",
          Source: "poc.files",
          DetailType: detailType,
          Detail: JSON.stringify(detail),
        },
      ],
    }),
  });
  expect(response.ok()).toBe(true);
}

test("Files tells a side in the app and by email until someone turns that off, and asks for copies to be deleted whatever they chose", async ({
  request,
}) => {
  const run = ulid().toLowerCase();
  const email = `files-${run}@example.com`;
  const provider = { id: ulid(), name: "Liffey Payroll" };
  await joinPayrollProvider(provider.id, email);
  const subjects = async () => ({
    inApp: (await notificationsFor(email)).map(({ subject }) => subject).sort(),
    email: (await emailsTo(email)).map(({ subject }) => subject).sort(),
  });

  try {
    await announce(request, "Transfer available", provider);

    await expect(async () => {
      expect(await subjects()).toEqual({
        inApp: ["Files from UK Operations"],
        email: ["Files from UK Operations"],
      });
    }).toPass(novuDelivery);
    const [sent] = await emailsTo(email);
    expect(sent!.text).toContain("UK Operations sent you 2 files.");
    expect(sent!.links).toContain(`${urls.shell}/files/your-files`);
    // One row in Settings: the critical workflow is never a preference.
    const preferences = await preferencesOf(email);
    expect(preferences).toMatchObject({
      "files-changed": { in_app: true, email: true },
    });
    expect(preferences).not.toHaveProperty("files-critical");

    // Both off: neither the recall nor any email of it comes, but being asked
    // to delete copies does, on both.
    await choosePreferences(email, "files-changed", {
      in_app: false,
      email: false,
    });
    await announce(request, "Transfer recalled", provider, {
      sender: null,
      toldApart: [],
    });
    await announce(request, "Copies to delete", provider, {
      person: { id: `auth0|${run}`, email },
    });

    await expect(async () => {
      expect(await subjects()).toEqual({
        inApp: ["Files from UK Operations", "Please delete your copies"],
        email: ["Files from UK Operations", "Please delete your copies"],
      });
      // Novu had the recall too, and its preference stopped it.
      expect(await emailStepsFor(email)).toContainEqual(
        expect.objectContaining({
          subject: "Files recalled",
          status: "canceled",
        }),
      );
    }).toPass(novuDelivery);
  } finally {
    await deleteSubscribers(e2eNovu(), [email]);
  }
});
