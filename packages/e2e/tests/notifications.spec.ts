import { randomBytes } from "node:crypto";

import type { FrameLocator } from "@playwright/test";

import { urls } from "../playwright.config";
import { e2eNovu } from "../stub/novu.ts";
import { appIn } from "./frames";
import { expect, signInAtStub, test, user } from "./test";

// Notifications end to end, against the real local Novu's e2e organisation:
// a write's Event goes through the stub's EventBridge to the Inbox's real
// subscriber handler, which triggers `record-changed` in Novu. Global setup
// deletes the stub's Users' subscribers, so each run starts with none.

/** How long a Notification may take to reach Novu. */
const delivery = { timeout: 15_000 };

/** A name no seeded or other test's record has. */
function unique(name: string) {
  return `${name} ${randomBytes(4).toString("hex")}`;
}

/** A Notification as Novu's API lists a subscriber's in-app messages. */
interface Message {
  subject?: string;
  content: string;
  transactionId: string;
  payload?: { data?: Record<string, unknown> };
  data?: Record<string, unknown>;
}

/** The in-app messages Novu holds for `email`'s subscriber, newest first. */
async function notificationsFor(email: string): Promise<Message[]> {
  const { apiUrl, secretKey } = e2eNovu();
  const url = new URL("/v1/messages", apiUrl);
  url.searchParams.set("channel", "in_app");
  url.searchParams.set("subscriberId", email);
  url.searchParams.set("limit", "100");
  const response = await fetch(url, {
    headers: { Authorization: `ApiKey ${secretKey}` },
  });
  if (!response.ok) {
    throw new Error(
      `Novu answered ${response.status}: ${await response.text()}`,
    );
  }
  return ((await response.json()) as { data: Message[] }).data;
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
  test.use({ user: "bob" });

  test("makes a Notification for its Owner in Novu", async ({ page }) => {
    const app = appIn(page);
    const name = unique("Nadia Notify");
    const owner = user("carol").email;

    // Bob adds a Worker with an email of its own, then makes Carol its
    // Owner by giving it hers.
    await page.goto(`${urls.shell}/worker/workers/new`);
    await app.getByRole("textbox", { name: "Name" }).fill(name);
    await app.getByRole("textbox", { name: "Role" }).fill("Site supervisor");
    await app.getByRole("textbox", { name: "Location" }).fill("Porto");
    await choose(app, "Status", "Active");
    await choose(app, "Country", "Portugal");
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
          content: "Bob Okafor added you as a Worker.",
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
    const name = unique("Ada Bell");
    const bell = page.getByRole("button", { name: /^Notifications, / });

    // Alice has the Shell open, with the bell connected and nothing unread.
    await page.goto(`${urls.shell}/home`);
    await expect(bell).toHaveAttribute("data-connected", "true", delivery);
    await expect(bell).toHaveAccessibleName("Notifications, 0 unread");

    // Bob adds a Worker with Alice's email, so she owns it.
    const bobs = await browser.newContext();
    await signInAtStub(bobs, "bob");
    const bobsPage = await bobs.newPage();
    const app = appIn(bobsPage);
    await bobsPage.goto(`${urls.shell}/worker/workers/new`);
    await app.getByRole("textbox", { name: "Name" }).fill(name);
    await app.getByRole("textbox", { name: "Role" }).fill("Analyst");
    await app.getByRole("textbox", { name: "Location" }).fill("Porto");
    await choose(app, "Status", "Active");
    await choose(app, "Country", "Portugal");
    await app.getByRole("textbox", { name: "Email" }).fill(user("alice").email);
    await app.getByLabel("Start date").fill("2026-03-01");
    await save(app, name);
    const workerId = new URL(bobsPage.url()).pathname.split("/").at(-1);
    await bobs.close();

    // Alice's count rises without a reload.
    await expect(bell).toHaveAccessibleName(
      "Notifications, 1 unread",
      delivery,
    );

    await bell.click();
    const sheet = page.getByRole("dialog", { name: "Notifications" });
    const row = sheet
      .getByRole("region", { name: "New" })
      .getByRole("link", { name: new RegExp(name) });
    await expect(row).toContainText("Bob Okafor added you as a Worker.");
    await row.click();

    // It opens the Worker's Details in the Shell, and is read.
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
  });
});
