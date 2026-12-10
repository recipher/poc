import { randomBytes } from "node:crypto";

import type { APIRequestContext, FrameLocator, Page } from "@playwright/test";
import type { LegalEntityDetail, LegalEntityDetailType } from "@poc/events";

import { urls } from "../playwright.config";
import { stubUrl } from "../stub/config.ts";
import { appIn } from "./frames";
import { expect, test } from "./test";

// Account's Legal Entities tab, from Entities' Events: Entities doesn't run
// in this suite, so each test puts hand-made `poc.entities` Events on the
// stub's Bus, which routes them to Account's real subscriber, as the stage's
// rule does, and whose Nudges the open tab hears (ADR 0016). Each test
// makes its own Legal Entity, so it runs beside the others.

/** How long an Event may take to reach Account's Copy and the open tab. */
const delivery = { timeout: 10_000 };

/** Brightside Homes, a seeded Account (Account's `db/seeded-accounts.ts`), which tom Owns. */
const brightside = "01KHA4R700G65WGGBC6TEJW7C0";

/** A ULID no other test's record or Event has. */
function ulid() {
  const crockford = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const random = [...randomBytes(22)].map((byte) => crockford[byte % 32]);
  return `01KH${random.join("")}`;
}

/** A Legal Entity of Brightside's no seeded or other test's has. */
function newLegalEntity(): LegalEntityDetail["legalEntity"] {
  return {
    id: ulid(),
    legalName: `Brightside Lettings ${randomBytes(4).toString("hex")} LLC`,
    country: "US",
    registrationNumber: "84-7654321",
    accountId: brightside,
    archived: false,
    version: 1,
    updatedAt: new Date().toISOString(),
    updatedBy: { id: "auth0|alice", name: "Alice Martin", email: "a@x.test" },
  };
}

/** Puts `legalEntity` on the stub's Bus in Entities' `detailType`, as Entities' outbox does. */
async function announce(
  request: APIRequestContext,
  detailType: LegalEntityDetailType,
  legalEntity: LegalEntityDetail["legalEntity"],
) {
  const detail: LegalEntityDetail = {
    id: ulid(),
    by: legalEntity.updatedBy,
    legalEntity,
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
          Source: "poc.entities",
          DetailType: detailType,
          Detail: JSON.stringify(detail),
        },
      ],
    }),
  });
  expect(response.ok()).toBe(true);
}

/** Brightside's Legal Entities tab. */
const tabUrl = `${urls.shell}/account/accounts/${brightside}/legal-entities`;

/** The tab's row for `legalName`. */
const rowOf = (app: FrameLocator, legalName: string) =>
  app
    .getByRole("list", { name: "Legal entities" })
    .getByRole("listitem")
    .filter({ hasText: legalName });

/**
 * Opens the tab and waits until it hears Nudges: nothing replays one sent
 * before. Marks Account's window, so `unreloaded` can tell the tab updated
 * in place.
 */
async function openHearing(page: Page) {
  await page.goto(tabUrl);
  await expect(appIn(page).locator(":root")).toHaveAttribute(
    "data-nudges",
    "connected",
    delivery,
  );
  await accountFrame(page).evaluate(() => {
    (window as { unreloaded?: boolean }).unreloaded = true;
  });
}

/** Account's frame under the Shell. */
const accountFrame = (page: Page) =>
  page.frame({ url: /account\.poc\.localhost/ })!;

/** Whether the window `openHearing` marked is still the one open. */
async function unreloaded(page: Page) {
  return accountFrame(page).evaluate(
    () => (window as { unreloaded?: boolean }).unreloaded,
  );
}

test.describe("An Account's Legal Entities tab", () => {
  test("shows a Legal Entity Entities adds, then badges it once Archived, without a reload, linking it into Entities for an Administrator", async ({
    page,
    request,
  }) => {
    const app = appIn(page);
    const legalEntity = newLegalEntity();
    const row = rowOf(app, legalEntity.legalName);
    await openHearing(page);

    await announce(request, "Legal Entity added", legalEntity);

    await expect(row).toBeVisible(delivery);
    await expect(row).toContainText("84-7654321");
    await expect(row).not.toContainText("Archived");
    await expect(row.getByRole("link")).toHaveAttribute(
      "href",
      `${urls.shell}/entities/entities/${legalEntity.id}?belongs-to=${brightside}`,
    );
    await expect(
      app.getByRole("link", { name: "Add legal entity" }),
    ).toHaveAttribute(
      "href",
      `${urls.shell}/entities/entities/new?belongs-to=${brightside}`,
    );

    await announce(request, "Legal Entity archived", {
      ...legalEntity,
      archived: true,
      version: 2,
    });

    await expect(row).toContainText("Archived", delivery);
    expect(await unreloaded(page)).toBe(true);
  });
});

test.describe("An Account Owner who isn't an Administrator", () => {
  test.use({ user: "tom" });

  test("sees his Account's Legal Entities with no links into Entities and no Add", async ({
    page,
    request,
  }) => {
    const app = appIn(page);
    const legalEntity = newLegalEntity();
    const row = rowOf(app, legalEntity.legalName);
    await openHearing(page);

    await announce(request, "Legal Entity added", legalEntity);

    await expect(row).toBeVisible(delivery);
    await expect(row.getByRole("link")).toHaveCount(0);
    await expect(
      app.getByRole("link", { name: "Add legal entity" }),
    ).toHaveCount(0);
  });
});
