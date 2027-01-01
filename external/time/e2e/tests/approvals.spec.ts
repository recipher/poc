import type { Page } from "@playwright/test";

import {
  ownStepsAccount,
  steppingWorker,
  stubUrl,
  timeUrl,
  users,
} from "../config.ts";
import { expect, open, pageAs, test } from "../test.ts";

// An Account's own Approval workflow (ADR 0126), from setting it up to a
// request passing both its steps, on the suite's fixed today, Monday 15 June
// 2026. mei, Evergreen Maintenance's Owner, holds every role on it, but
// passes only one step of a request; naoko, its HR manager, passes the other.

test.use({ user: "mei", viewport: { width: 1280, height: 800 } });

/** Approves the request whose dialog is open, waiting until it's done. */
async function approveOpened(page: Page) {
  const approve = page
    .getByRole("dialog")
    .getByRole("button", { name: "Approve", exact: true });
  await approve.click();
  await expect(approve).toHaveCount(0);
}

test("takes a request through an Account’s own two steps, with two people", async ({
  page,
  browser,
}) => {
  test.slow();
  await open(page, `${timeUrl}/approvals`);
  await expect(
    page.getByText(`${ownStepsAccount.name} follows the default`),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Set up your own Approval steps" })
    .click();
  const steps = page
    .getByRole("list", { name: "Approval steps" })
    .getByRole("listitem");
  for (const kind of ["HR managers", "The Account Owner", "The HR team"]) {
    await steps.first().getByRole("checkbox", { name: kind }).uncheck();
  }
  await page.getByRole("button", { name: "Add an Approval step" }).click();
  await steps.nth(1).getByRole("checkbox", { name: "HR managers" }).check();
  await steps.nth(1).getByRole("checkbox", { name: "It’s at least" }).check();
  await steps.nth(1).getByRole("spinbutton", { name: "Days" }).fill("3");
  await page.getByRole("button", { name: "Save" }).click();
  // In development a toast shows only while the App and `@poc/ui` share Sonner.
  await expect(
    page.getByRole("region", { name: /^Notifications/ }).getByRole("status"),
  ).toContainText("Saved the Approval steps");
  await expect(
    page.getByText(`${ownStepsAccount.name} has its own Approval steps`),
  ).toBeVisible();
  await expect(steps.nth(1)).toContainText(
    "Only for requests of at least 3 days",
  );
  await expect(
    page.getByRole("complementary", { name: "History" }),
  ).toContainText(`${users.mei.name} set up its own Approval steps`);
  const accepted = await page.request.get(`${stubUrl}/__test/events`);
  expect(await accepted.json()).toContainEqual(
    expect.objectContaining({
      detailType: "Approval workflow changed",
      detail: expect.objectContaining({
        accountId: ownStepsAccount.id,
        workflow: "own",
      }),
    }),
  );

  // grace asks for five days, so needs both steps.
  const grace = await pageAs(browser, "grace");
  await open(grace.page, `${timeUrl}/my-time-off`);
  const days = grace.page.getByRole("button", {
    name: /^(Monday 6|Friday 10) July 2026:/,
  });
  await days.first().click();
  await days.last().click();
  await grace.page
    .getByRole("form", { name: "Time off" })
    .getByRole("combobox", { name: "Type" })
    .click();
  await grace.page.getByRole("option", { name: "Annual leave" }).click();
  const needs = grace.page.getByRole("list", { name: "Who approves it" });
  await expect(needs.getByRole("listitem")).toHaveText([
    /A Workforce manager/,
    /An HR manager/,
  ]);
  await grace.page.getByRole("button", { name: "Request Leave" }).click();
  await expect(
    grace.page.getByRole("button", {
      name: "Monday 6 July 2026: Working day, 8 hours, Annual leave (Requested)",
    }),
  ).toBeVisible();

  const request = new RegExp(`${steppingWorker.name}.*6.*10 Jul`);
  const requests = `${timeUrl}/team?list=requests`;
  const waitingForYou = { name: /^Waiting for you/ };
  const waitingForOthers = { name: /^Waiting for others/ };

  // At the first step it waits for mei, and not for naoko.
  const naoko = await pageAs(browser, "naoko");
  await open(naoko.page, requests);
  await expect(
    naoko.page
      .getByRole("list", waitingForOthers)
      .getByRole("link", { name: request }),
  ).toContainText("Waiting for a Workforce manager");

  await open(page, requests);
  await page
    .getByRole("list", waitingForYou)
    .getByRole("link", { name: request })
    .click();
  await approveOpened(page);

  // mei could pass the second too, had she not passed the first.
  await open(page, requests);
  await expect(
    page
      .getByRole("list", waitingForOthers)
      .getByRole("link", { name: request }),
  ).toContainText("Waiting for an HR manager");
  await expect(page.getByRole("list", waitingForYou)).toHaveCount(0);

  await open(grace.page, `${timeUrl}/my-time-off`);
  await grace.page
    .getByRole("button", {
      name: "Monday 6 July 2026: Working day, 8 hours, Annual leave (Requested)",
    })
    .click();
  await expect(needs.getByRole("listitem")).toHaveText([
    new RegExp(`A Workforce manager.*Approved by ${users.mei.name}`),
    /An HR manager.*Waiting/,
  ]);

  await open(naoko.page, requests);
  await naoko.page
    .getByRole("list", waitingForYou)
    .getByRole("link", { name: request })
    .click();
  await approveOpened(naoko.page);
  await naoko.context.close();

  await open(grace.page, `${timeUrl}/my-time-off`);
  await grace.page
    .getByRole("button", {
      name: "Monday 6 July 2026: Working day, 8 hours, Annual leave (Approved)",
    })
    .click();
  await expect(needs.getByRole("listitem")).toHaveText([
    new RegExp(`Approved by ${users.mei.name}`),
    new RegExp(`Approved by ${users.naoko.name}`),
  ]);
  await grace.context.close();
});
