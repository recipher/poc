import { deleteSubscribers } from "../../inbox/novu/subscribers.ts";
import { urls } from "../playwright.config";
import { e2eNovu } from "../stub/novu.ts";
import { announceEvent, ulid } from "./bus.ts";
import { emailsTo } from "./mailpit.ts";
import { choosePreferences, notificationsFor, preferencesOf } from "./novu.ts";
import { expect, test } from "./test";
import { novuDelivery } from "./timeouts.ts";

// Entities' Events through the Inbox's real subscriber handler and the local
// Novu (ADR 0116). Entities, an External App, doesn't run in this suite, so
// the test announces one itself, about someone no other test has. Those that
// tell every Administrator are `subscriber/entities.test.ts`'s alone: here
// they'd land in other tests' Inboxes.

test("Entities tells someone added to a Payroll provider that they have access, by email too, whatever they chose", async ({
  request,
}) => {
  const email = `entities-${ulid().toLowerCase()}@example.com`;
  const member = { email, endsOn: "2099-01-04" };
  const by = { id: "auth0|ada", name: "Ada Admin", email: "ada@example.com" };
  // Everything they can turn off, off.
  await choosePreferences(email, "entities-changed", {
    in_app: false,
    email: false,
  });

  try {
    await announceEvent(request, "poc.entities", "Payroll provider changed", {
      id: ulid(),
      by,
      payrollProvider: {
        id: ulid(),
        name: "Liffey Payroll",
        kind: "external",
        country: "IE",
        region: null,
        members: [member],
        archived: false,
        version: 2,
        updatedAt: new Date().toISOString(),
        updatedBy: by,
      },
      before: { members: [] },
    });

    const subject = "You now have access for Liffey Payroll";
    await expect(async () => {
      expect(await notificationsFor(email)).toEqual([
        expect.objectContaining({ subject }),
      ]);
      expect(await emailsTo(email)).toEqual([
        expect.objectContaining({ subject }),
      ]);
    }).toPass(novuDelivery);
    const [sent] = await emailsTo(email);
    expect(sent!.links).toContain(`${urls.shell}/files/your-files`);
    // One row in Settings: the one that's always sent is never a preference.
    const preferences = await preferencesOf(email);
    expect(preferences).toHaveProperty("entities-changed");
    expect(preferences).not.toHaveProperty("access-given");
  } finally {
    await deleteSubscribers(e2eNovu(), [email]);
  }
});
