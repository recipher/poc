import { randomBytes } from "node:crypto";

import type {
  APIRequestContext,
  Browser,
  FrameLocator,
  Locator,
  Page,
} from "@playwright/test";
import { type PayRunRecord, payRunDetail } from "@poc/events";

import { urls } from "../playwright.config";
import {
  maintenance,
  filesTestUrl,
  maintenanceUrls,
  stubUrl,
  timeTestUrl,
  users,
} from "../stub/config.ts";
import { letUseFiles } from "./fga";
import { choose, chooseCountry, pickDate } from "./forms";
import { appIn, apps } from "./frames";
import { expect, signInAtStub, test } from "./test";
import { within } from "./timeouts.ts";

// Home (ADR 0108) for each kind of User, in the Shell's frame: from its
// Copies, as its local seed and Events leave them, and from what the
// stand-ins for Time, Entities and Files answer the credential it signs (ADR 0107).
// Who sees which part is `who-sees-what.spec.ts`' too, and its figures
// changing without a reload `nudges.spec.ts`'.

/** What needs the User's attention, a line each, in order. */
const attentionIn = (home: FrameLocator) =>
  home.getByRole("region", { name: /^Needs attention/ }).getByRole("listitem");

/** The panel or section called `name`. */
const partOf = (home: FrameLocator, name: string) =>
  home.getByRole("region", { name, exact: true });

/** Opens Home at `path`, and waits for it to hydrate, so its links and tabs work. */
async function openHome(
  page: Page,
  path = "/home",
  shell: string = urls.shell,
) {
  await page.goto(`${shell}${path}`);
  await expect(page).toHaveTitle("Home");
  return appIn(page);
}

test.describe("an Administrator's Home", () => {
  test("shows the state of the whole business, with what needs attention first", async ({
    page,
  }) => {
    const home = await openHome(page);

    // Three Overdue seeded, and mei's once her test has run.
    await expect(attentionIn(home)).toHaveText([
      /^[34] Overdue Pay runs$/,
      "2 Blocked Pay runs",
      "1 possible mistake in Files",
      "4 Draft Schedules awaiting approval (1 Out of date)",
      /^\d+ Misassigned Workers?$/,
      "2 things to do in Files",
    ]);

    const figures = partOf(home, "Key figures").getByRole("link");
    await expect(figures).toHaveText([
      /^Active workers\s*\d+of \d+ Workers$/,
      /^Open accounts\s*\d+of \d+ Accounts$/,
      /^Legal Entities\s*\d+\d+ Pay groups$/,
      /^Active Pay runs\s*\d+[34] Overdue · 2 Blocked$/,
    ]);

    const payRuns = partOf(home, "Active Pay runs").getByRole("listitem");
    await expect(payRuns).toHaveCount(5);
    const acmes = payRuns.filter({ hasText: "Acme Construction Ltd" });
    await expect(acmes).toContainText("Overdue");
    await expect(acmes).toContainText("In progress");
    await expect(acmes).toContainText("Next Milestone: Payroll run");

    const changes = partOf(home, "Workforce changes");
    await expect(
      changes.getByRole("list", { name: "Upcoming starters" }),
    ).toContainText("Priyanka Nair");
    await expect(
      changes.getByRole("list", { name: "Upcoming leavers" }),
    ).toContainText("Jonas Weber");

    // The business as a whole: no Accounts to choose from, nor work of hers.
    await expect(home.getByRole("tablist")).toHaveCount(0);
    await expect(partOf(home, "My work")).toHaveCount(0);
  });

  test("opens each App at what the line or the row is about", async ({
    page,
  }) => {
    let home = await openHome(page);
    // Track doesn't run in this suite, so only where it would open.
    await attentionIn(home)
      .getByRole("link", { name: "2 Blocked Pay runs" })
      .click();
    await expect(page).toHaveURL(`${urls.shell}/track/pay-runs?status=blocked`);

    home = await openHome(page);
    await attentionIn(home).getByRole("link", { name: "Misassigned" }).click();
    await expect(page).toHaveURL(/\/worker\/?\?misassigned/);
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();

    home = await openHome(page);
    await partOf(home, "Workforce changes")
      .getByRole("link", { name: "Priyanka Nair" })
      .click();
    await expect(page).toHaveURL(/\/worker\/workers\/\w+$/);
    await expect(
      appIn(page)
        .getByRole("region", { name: "Selected worker" })
        .getByRole("heading", { name: "Priyanka Nair" }),
    ).toBeVisible();
  });
});

/** mei's seeded Account, whose seeded Pay group is Evergreen Maintenance K.K.'s. */
const evergreen = {
  id: "01KJ1AAP00PSEQBBXCNDT44NS0",
  name: "Evergreen Maintenance",
  payGroupId: "01KJ4M8Z2B3W5Q6R7T8V9PG010",
};

/** The day `days` from today, in UTC. */
const dayFromToday = (days: number) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

/**
 * Evergreen's Pay run, Overdue, as Track announces one it adds: it's not
 * among those Home's local seed holds. The same each time, so a retry's
 * changes nothing.
 */
const payRun = {
  id: "01KH0E2EH0ME0000000000PR01",
  payGroupId: evergreen.payGroupId,
  cycleKind: "regular",
  payDate: dayFromToday(10),
  status: "in-progress",
  cycleArchived: false,
  milestones: [
    {
      id: "01KH0E2EH0ME0000000000MS01",
      name: "Input cutoff",
      plannedDate: dayFromToday(-2),
      state: "pending",
      position: 0,
    },
  ],
  version: 1,
} satisfies PayRunRecord;

/** Puts Track's `Pay run added` for `payRun` on the stub's Bus. */
async function announcePayRun(request: APIRequestContext) {
  const detail = payRunDetail.parse({
    id: "01KH0E2EH0ME0000000000EV01",
    by: { id: "system", name: "System", email: "" },
    payRunId: payRun.id,
    payRun,
  });
  const response = await request.post(stubUrl, {
    headers: {
      "X-Amz-Target": "AWSEvents.PutEvents",
      "Content-Type": "application/x-amz-json-1.1",
    },
    data: JSON.stringify({
      Entries: [
        {
          EventBusName: "poc-e2e-Bus",
          Source: "poc.track",
          DetailType: "Pay run added",
          Detail: JSON.stringify(detail),
        },
      ],
    }),
  });
  expect(response.ok()).toBe(true);
}

/**
 * Has alice, an Administrator, give mei a second Account, called `account`,
 * and a Worker of her own at Evergreen, unless an earlier attempt has: a
 * Worker's email is unique. Gives the Account's id.
 */
async function giveMei(browser: Browser, account: string): Promise<string> {
  const context = await browser.newContext();
  await signInAtStub(context, "alice");
  const page = await context.newPage();
  const app = appIn(page);

  await page.goto(`${urls.shell}/account/accounts/new`);
  await app.getByRole("textbox", { name: "Name" }).fill(account);
  await app.getByRole("textbox", { name: "Owner email" }).fill(users.mei.email);
  await choose(app, "Plan", "Team");
  await choose(app, "Status", "Active");
  await chooseCountry(app, "Portugal");
  await pickDate(app, "Customer since", "2026-01-15");
  await app.getByRole("spinbutton", { name: "Seats" }).fill("12");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(
    app
      .getByRole("region", { name: "Selected account" })
      .getByRole("heading", { name: account }),
  ).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").at(-1)!;

  await page.goto(`${urls.shell}/worker/workers/new?account=${evergreen.id}`);
  await expect(app.getByRole("combobox", { name: "Account" })).toHaveText(
    evergreen.name,
  );
  await app.getByRole("textbox", { name: "Name" }).fill(users.mei.name);
  await app.getByRole("textbox", { name: "Email" }).fill(users.mei.email);
  await app.getByRole("textbox", { name: "Role" }).fill("Director");
  await app.getByRole("textbox", { name: "Location" }).fill("Osaka");
  await choose(app, "Status", "Active");
  await chooseCountry(app, "Japan");
  await pickDate(app, "Start date", "2026-03-01");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(
    app
      .getByRole("region", { name: "Selected worker" })
      .getByRole("heading", { name: users.mei.name })
      .or(app.getByText("Another worker has this email")),
  ).toBeVisible();

  await context.close();
  return id;
}

/** What Time counts of a Worker's own, as the stand-in answers. */
const ownItems = [
  "3 Missing days on your Timesheet",
  "Your Absence has no end date yet",
  "1 Carry-over of yours expires soon",
  "1 Requirement you haven’t booked yet",
];

test.describe("the Home of an Account Owner who's a Worker too", () => {
  test.use({ user: "mei" });

  test("shows her Accounts then her own work, narrowed to one Account by its tab, her own work staying", async ({
    page,
    browser,
    request,
  }) => {
    test.slow();
    const other = `Mizu ${randomBytes(4).toString("hex")}`;
    const otherId = await giveMei(browser, other);
    await announcePayRun(request);

    // Once Home's Copies and lists have all three.
    let home = appIn(page);
    await expect(async () => {
      home = await openHome(page);
      await expect(home.getByRole("tab", { name: other })).toBeVisible({
        timeout: 1000,
      });
      await expect(partOf(home, "My work")).toBeVisible({ timeout: 1000 });
      await expect(
        attentionIn(home).getByRole("link", { name: "1 Overdue Pay run" }),
      ).toBeVisible({ timeout: 1000 });
    }).toPass(within(20_000));

    // One strip for both, her Accounts' above her own.
    const everything = [
      "1 Overdue Pay run",
      "6 Leave requests to decide",
      "4 Missing days on your Workers’ Timesheets",
      "1 Open Absence among your Workers",
      "2 Requirements not yet booked among your Workers",
      ...ownItems,
    ];
    await expect(attentionIn(home)).toHaveText(everything);
    await expect(home.getByRole("heading", { level: 2 })).toHaveText([
      /^Needs attention/,
      "Accounts",
      "My work",
    ]);
    await expect(
      home.getByRole("tab", { name: "All Accounts" }),
    ).toHaveAttribute("aria-selected", "true");
    // Whose each row is, while they may be any Account's.
    const leave = partOf(home, "Leave to decide");
    const payRuns = partOf(home, "Active Pay runs");
    await expect(leave.getByText(evergreen.name)).toHaveCount(2);
    await expect(
      payRuns.getByText(evergreen.name, { exact: true }),
    ).toHaveCount(1);
    await expect(
      partOf(home, "My work").getByText(users.mei.name),
    ).toBeVisible();

    // Evergreen alone: the same rows, no longer saying whose.
    await home.getByRole("tab", { name: evergreen.name }).click();
    await expect(page).toHaveURL(`${urls.shell}/home?account=${evergreen.id}`);
    await expect(partOf(home, evergreen.name)).toBeVisible();
    await expect(leave.getByRole("listitem")).toHaveCount(2);
    await expect(leave.getByText(evergreen.name)).toHaveCount(0);
    await expect(payRuns.getByRole("listitem")).toHaveCount(1);
    await expect(
      payRuns.getByText(evergreen.name, { exact: true }),
    ).toHaveCount(0);
    await expect(attentionIn(home)).toHaveText(everything);
    await expect(
      attentionIn(home).getByRole("link", { name: "1 Overdue Pay run" }),
    ).toHaveAttribute(
      "href",
      `${urls.shell}/track/pay-runs?overdue=yes&account=${evergreen.id}`,
    );

    // The other has nothing going on: her own work is all that's left.
    await home.getByRole("tab", { name: other }).click();
    await expect(page).toHaveURL(`${urls.shell}/home?account=${otherId}`);
    await expect(attentionIn(home)).toHaveText(ownItems);
    await expect(payRuns).toContainText("No active pay runs.");
    await expect(leave).toHaveCount(0);
    await expect(partOf(home, "Who’s off")).toContainText(
      "No one is off over the next 14 days.",
    );
    await expect(
      partOf(home, "My work").getByText(users.mei.name),
    ).toBeVisible();

    await home.getByRole("tab", { name: "All Accounts" }).click();
    await expect(page).toHaveURL(`${urls.shell}/home`);
    await expect(attentionIn(home)).toHaveText(everything);

    // An Account that isn't hers is as none, without a word.
    home = await openHome(page, "/home?account=01KH2DJ200SHCYE5YWRWCEN6CD");
    await expect(
      home.getByRole("tab", { name: "All Accounts" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(attentionIn(home)).toHaveText(everything);
    await expect(home.getByRole("alert")).toHaveCount(0);
  });
});

test.describe("a Worker's Home", () => {
  test.use({ user: "sanne" });

  test("shows who she is and what Time says of her, with no headings between", async ({
    page,
  }) => {
    const home = await openHome(page);

    await expect(attentionIn(home)).toHaveText(ownItems);
    const work = partOf(home, "My work");
    await expect(work.getByText("Sanne Visser")).toBeVisible();
    await expect(work.getByText("Acme Construction")).toBeVisible();
    await expect(home.getByRole("heading", { name: "My work" })).toHaveCount(0);
    await expect(partOf(home, "Accounts")).toHaveCount(0);

    await expect(partOf(home, "Coming up").getByRole("listitem")).toHaveText([
      /^Sickness/,
      /^River Day/,
      /^Annual leave/,
      /^Closed/,
    ]);
    await expect(partOf(home, "Balances")).toContainText("15 days left");
    await expect(partOf(home, "Timesheet")).toContainText("1 Missing");

    await attentionIn(home)
      .getByRole("link", { name: "3 Missing days on your Timesheet" })
      .click();
    await expect(page).toHaveURL(`${urls.shell}/time/my-timesheet`);
  });
});

test.describe("a Worker's Home while Time fails", () => {
  test.use({ user: "callum" });

  test("keeps who he is and says Time couldn't be loaded, and Try again brings its panels", async ({
    page,
    request,
  }) => {
    /** Has the stand-in Time fail for him, or answer again. */
    const timeFails = async (fails: boolean) => {
      const response = await request.post(timeTestUrl, {
        data: { email: users.callum.email, fails },
      });
      expect(response.ok()).toBe(true);
    };
    await timeFails(true);

    const home = await openHome(page);

    const alert = home.getByRole("alert");
    await expect(alert).toContainText("Couldn’t load Time summary right now.");
    const work = partOf(home, "My work");
    await expect(work.getByText("Callum Reid")).toBeVisible();
    await expect(attentionIn(home)).toHaveCount(0);
    await expect(partOf(home, "Balances")).toHaveCount(0);

    // Still failing, it says so again.
    const tryAgain = home.getByRole("button", { name: "Try again" });
    const retried = page.waitForResponse(`${urls.home}/_.data`);
    await tryAgain.click();
    await (await retried).finished();
    await expect(tryAgain).toBeEnabled();
    await expect(alert).toBeVisible();

    await timeFails(false);
    await tryAgain.click();

    await expect(partOf(home, "Balances")).toContainText("15 days left");
    await expect(attentionIn(home)).toHaveText(ownItems);
    await expect(alert).toHaveCount(0);
  });
});

test.describe("the Home of a User who owns nothing", () => {
  test.use({ user: "lucy" });

  test("greets them and says how it fills, and nothing else", async ({
    page,
  }) => {
    const home = await openHome(page);

    await expect(home.getByText("Hello, Lucy Fraser.")).toBeVisible();
    await expect(
      home.getByText(
        "You don’t have access to any Workers or Accounts yet. When an Administrator or Account Owner adds you, your overview will appear here.",
      ),
    ).toBeVisible();
    const main = home.getByRole("main");
    await expect(main.getByRole("link")).toHaveCount(0);
    await expect(main.getByRole("heading")).toHaveCount(0);
  });
});

test.describe("the Home of a User with only Files", () => {
  test.use({ user: "nora" });

  test("says when Files can't be reached, and Try again brings what's waiting there", async ({
    page,
    request,
  }) => {
    /** Has the stand-in Files fail for her, or answer again. */
    const filesFails = async (fails: boolean) => {
      const response = await request.post(filesTestUrl, {
        data: { email: users.nora.email, fails },
      });
      expect(response.ok()).toBe(true);
    };
    await letUseFiles(users.nora.email);
    await filesFails(true);

    const home = await openHome(page);

    await expect(home.getByText("Hello, Nora Lind.")).toBeVisible();
    await expect(home.getByRole("alert")).toContainText(
      "Home couldn’t check what’s waiting for you in Files.",
    );
    await expect(home.getByText(/You don’t have access/)).toHaveCount(0);

    await filesFails(false);
    await home.getByRole("button", { name: "Try again" }).click();

    await expect(attentionIn(home)).toHaveText([
      "Confirm you deleted your copies (1)",
      "2 files to download",
      "1 File request to answer (1 overdue)",
    ]);
    await expect(home.getByRole("alert")).toHaveCount(0);
    await attentionIn(home)
      .getByRole("link", { name: "2 files to download" })
      .click();
    // Files doesn't run in this suite, so only where it would open.
    await expect(page).toHaveURL(`${urls.shell}/files/your-files`);
  });
});

// The Home with a switch of its own, on which every App it shows anything of
// is under Maintenance (`maintenance.home`), framed by the Shell whose Worker
// is.
test.describe("Home while other Apps are under Maintenance", () => {
  /** The marks on what an App under Maintenance owns, in `part`. */
  const marksIn = (part: Locator) =>
    part.getByText("Under maintenance", { exact: true });

  /**
   * Opens that Home, signed in at the suite's Shell, whose Session its shares:
   * two Shells and an App, or two, each from a cold cache, so the test gets
   * longer.
   */
  async function openShut(page: Page) {
    test.slow();
    await page.goto(`${urls.shell}/home`);
    await expect(apps(page)).toBeVisible();
    return openHome(page, "/home", maintenanceUrls.shell);
  }

  /** That Time's part says it's shut, calmly: what was said, and no retry. */
  async function expectTimeShut(home: FrameLocator) {
    await expect(home.getByText("Time is under maintenance")).toBeVisible();
    await expect(
      home.getByText(maintenance.home.apps.time.message),
    ).toBeVisible();
    await expect(home.getByText(/^Expected back/)).toBeVisible();
    await expect(home.getByRole("button", { name: "Try again" })).toHaveCount(
      0,
    );
    await expect(home.getByRole("alert")).toHaveCount(0);
  }

  test("tells an Administrator which, and keeps their figures, marked, with links that work", async ({
    page,
  }) => {
    const home = await openShut(page);

    // Entities' Drafts and Files' lines are left out, as neither is asked.
    await expect(attentionIn(home)).toHaveText([
      "Maintenance active: Worker, Time, Account, Files, Legal Entities, Track",
      /^[34] Overdue Pay runs$/,
      "2 Blocked Pay runs",
      /^\d+ Misassigned Workers?$/,
    ]);
    const figures = partOf(home, "Key figures");
    await expect(marksIn(figures)).toHaveCount(4);
    const payRuns = partOf(home, "Active Pay runs");
    await expect(marksIn(payRuns)).toBeVisible();
    await expect(payRuns.getByRole("listitem")).toHaveCount(5);
    const changes = partOf(home, "Workforce changes");
    await expect(marksIn(changes)).toBeVisible();
    await expect(changes.getByText("Priyanka Nair")).toBeVisible();

    await figures.getByRole("link", { name: /Active workers/ }).click();

    await expect(page).toHaveURL(`${maintenanceUrls.shell}/worker`);
    await expect(
      appIn(page).getByRole("heading", { name: "Worker is under maintenance" }),
    ).toBeVisible(within(20_000));
  });

  test.describe("for an Account Owner", () => {
    test.use({ user: "tom" });

    test("keeps his Account's panels, marked, and says Time is shut in place of its own", async ({
      page,
    }) => {
      const home = await openShut(page);

      await expect(attentionIn(home)).toHaveText(["1 Blocked Pay run"]);
      await expectTimeShut(home);
      for (const panel of [
        "Active Pay runs",
        "Workforce snapshot",
        "Entities & Pay groups",
      ]) {
        await expect(marksIn(partOf(home, panel))).toBeVisible();
      }
      await expect(partOf(home, "Leave to decide")).toHaveCount(0);
      await expect(partOf(home, "Who’s off")).toHaveCount(0);

      // Account's own mark, beside its link: open at this Shell, so it opens.
      const account = partOf(home, "Brightside Homes");
      await expect(marksIn(account)).toHaveCount(4);
      await account
        .getByRole("link", { name: "Open Brightside Homes" })
        .click();
      await expect(page).toHaveURL(
        `${maintenanceUrls.shell}/account/accounts/01KHA4R700G65WGGBC6TEJW7C0`,
      );
      await expect(
        appIn(page).getByRole("heading", { name: "Brightside Homes" }).first(),
      ).toBeVisible(within(20_000));
    });
  });

  test.describe("for a Worker", () => {
    test.use({ user: "sanne" });

    test("keeps who she is, marked, and says Time is shut in place of its panels", async ({
      page,
    }) => {
      const home = await openShut(page);

      const work = partOf(home, "My work");
      await expect(work.getByText("Sanne Visser")).toBeVisible();
      await expect(marksIn(work)).toBeVisible();
      await expectTimeShut(home);
      await expect(attentionIn(home)).toHaveCount(0);
      for (const panel of ["Coming up", "Balances", "Timesheet"]) {
        await expect(partOf(home, panel)).toHaveCount(0);
      }
      await expect(
        work.getByRole("link", { name: "My Worker record" }),
      ).toHaveAttribute(
        "href",
        `${maintenanceUrls.shell}/worker/workers/01KE5Q8600QHD3G5NVDNREMKPT`,
      );
    });
  });
});
