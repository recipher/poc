import type { Locator, Page } from "@playwright/test";

import {
  coveredWorker,
  coveringWorker,
  ownWorker,
  payrollManagerOf,
  timeUrl,
  users,
} from "../config.ts";
import { enterTime, expect, open, pageAs, test } from "../test.ts";

// An HR team member is an Approver of the Workers their teams cover (ADR
// 0123), on the suite's fixed today, Monday 15 June 2026: helen, whose team
// covers the Netherlands, so sanne, on Acme Construction, femke, Unallocated,
// and helen herself. Only femke and helen have anything changed here.

test.use({ user: "helen", viewport: { width: 1280, height: 800 } });

const teamOf = (page: Page) => page.getByRole("region", { name: "Team" });

/** Chooses `name` alone: its first day, then its last. */
async function chooseDay(scope: Page | Locator, name: string) {
  const day = scope.getByRole("button", { name: new RegExp(`^${name}:`) });
  await day.click();
  await day.click();
}

/** Asks for Annual leave on `on`, on the User's own My time off. */
async function requestLeave(page: Page, on: string) {
  await open(page, `${timeUrl}/my-time-off`);
  await chooseDay(page, on);
  await chooseType(page, "Annual leave");
  await page.getByRole("button", { name: "Request leave" }).click();
  await expect(
    page.getByRole("button", {
      name: `${on}: Working day, Annual leave (Requested)`,
    }),
  ).toBeVisible();
}

async function chooseType(page: Page, type: string) {
  await page
    .getByRole("form", { name: "Time off" })
    .getByRole("combobox", { name: "Type" })
    .click();
  await page.getByRole("option", { name: type }).click();
}

test("lists the Workers they cover, by Account and Unallocated, and opens no other", async ({
  page,
}) => {
  await open(page, `${timeUrl}/team`);
  const list = teamOf(page);
  const acmes = list.getByRole("list", { name: payrollManagerOf.name });
  const unallocated = list.getByRole("list", { name: "Unallocated" });
  await expect(acmes.getByRole("link")).toHaveText([
    new RegExp(ownWorker.name),
  ]);
  await expect(unallocated.getByRole("link")).toHaveText([
    new RegExp(coveredWorker.name),
    new RegExp(coveringWorker.name),
  ]);
  await expect(list.getByRole("list")).toHaveCount(2);

  await list
    .getByRole("link", { name: `Only ${payrollManagerOf.name}` })
    .click();
  await expect(page).toHaveURL(
    `${timeUrl}/team?account=${payrollManagerOf.id}`,
  );
  await expect(unallocated).toHaveCount(0);
  await expect(acmes.getByRole("link")).toHaveCount(1);

  await open(page, `${timeUrl}/team`);
  await list.getByRole("link", { name: "Only Unallocated" }).click();
  await expect(page).toHaveURL(`${timeUrl}/team?account=unallocated`);
  await expect(acmes).toHaveCount(0);
  await expect(unallocated.getByRole("link")).toHaveCount(2);

  // Luka Kovačević, on Brightside Homes in Croatia.
  const response = await page.goto(
    `${timeUrl}/team/01KEDEEB00QN9NMTWKHRHS5RQ9`,
  );
  expect(response?.status()).toBe(404);
});

test("decides, records and corrects for a Worker they cover, but never decides their own Leave, which an Administrator overrides", async ({
  page,
  browser,
}) => {
  test.slow();
  const femke = await pageAs(browser, "femke");
  await requestLeave(femke.page, "Monday 6 July 2026");
  await femke.context.close();
  await requestLeave(page, "Tuesday 7 July 2026");

  // What Home's "Leave to decide" opens: femke's request alone, not her own.
  await open(page, `${timeUrl}/team?decide=1&account=unallocated`);
  const row = teamOf(page).getByRole("link", { name: /to decide/ });
  await expect(row).toHaveText([new RegExp(`${coveredWorker.name}.*1 to`)]);
  // Team's Requests, narrowed as Home counts them, say the same.
  // However many there are before that: sanne's own spec asks for leave too.
  await teamOf(page)
    .getByRole("link", { name: /^Requests \(\d+\)$/ })
    .click();
  await teamOf(page)
    .getByRole("checkbox", { name: /only the HR team can decide \(1\)/ })
    .click();
  await expect(page).toHaveURL(/list=requests&hr=1/);
  await teamOf(page)
    .getByRole("list", { name: "Waiting for you (1)" })
    .getByRole("link", { name: new RegExp(coveredWorker.name) })
    .click();
  const waits = page.getByRole("list", { name: "Who approves it" });
  await expect(waits).toContainText("Waiting");
  await page.keyboard.press("Escape");
  await expect(waits).toHaveCount(0);
  const selected = page.getByRole("region", { name: "Selected worker" });
  const toDecide = selected.getByRole("region", { name: "To decide" });
  await toDecide.getByRole("button", { name: "Approve" }).click();
  await expect(
    selected.getByRole("button", {
      name: "Monday 6 July 2026: Working day, Annual leave (Approved)",
    }),
  ).toBeVisible();

  await chooseDay(selected, "Monday 13 July 2026");
  await chooseType(page, "Annual leave");
  await page.getByRole("button", { name: "Record leave" }).click();
  await expect(
    selected.getByRole("button", {
      name: "Monday 13 July 2026: Working day, Annual leave (Approved)",
    }),
  ).toBeVisible();
  await chooseDay(selected, "Wednesday 3 June 2026");
  await chooseType(page, "Sickness");
  await page.getByRole("button", { name: "Record absence" }).click();
  await expect(
    selected.getByRole("button", {
      name: /^Wednesday 3 June 2026: Working day, Sickness/,
    }),
  ).toBeVisible();

  const team = `${timeUrl}/team/${coveredWorker.id}`;
  await open(page, `${team}/timesheet?week=2026-06-08`);
  const tuesday = page.getByRole("row", { name: /^Tue 9 Jun\b/ });
  await tuesday.click();
  await enterTime(page.getByLabel("Start").first(), "08:00");
  await enterTime(page.getByLabel("End").first(), "16:00");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(tuesday).toContainText("08:00–16:00");

  await open(page, `${team}/working-pattern`);
  await page.getByRole("button", { name: "Add a Working pattern" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Week 1, Fri").fill("");
  await dialog.getByRole("button", { name: "See what it does" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page
      .getByRole("list", { name: "Working patterns" })
      .getByText("Mon–Thu, 8h a day · 32h a week"),
  ).toBeVisible();

  await open(page, `${timeUrl}/team/${coveringWorker.id}`);
  await expect(
    selected.getByRole("button", {
      name: "Tuesday 7 July 2026: Working day, Annual leave (Requested)",
    }),
  ).toBeVisible();
  await expect(selected.getByRole("button", { name: "Approve" })).toHaveCount(
    0,
  );

  // Nobody but an Administrator may decide it, in place of the step's own.
  const alice = await pageAs(browser, "alice");
  await open(alice.page, `${timeUrl}/team/${coveringWorker.id}`);
  const request = alice.page
    .getByRole("region", { name: "To decide" })
    .getByRole("article");
  await expect(
    request.getByRole("button", { name: "Approve", exact: true }),
  ).toHaveCount(0);
  await request.getByRole("button", { name: "Override…" }).click();
  const reason = "Nobody else covers her";
  await request.getByRole("textbox", { name: "Reason" }).fill(reason);
  await request.getByRole("button", { name: "Approve it" }).click();
  await expect(
    alice.page.getByRole("button", {
      name: "Tuesday 7 July 2026: Working day, Annual leave (Approved)",
    }),
  ).toBeVisible();
  await alice.context.close();

  await open(page, `${timeUrl}/my-time-off`);
  await page
    .getByRole("button", {
      name: "Tuesday 7 July 2026: Working day, Annual leave (Approved)",
    })
    .click();
  const history = page.getByRole("region", { name: "History" });
  await expect(history).toContainText(
    `${users.alice.name} approved it in place of`,
  );
  await expect(history).toContainText(reason);
});
