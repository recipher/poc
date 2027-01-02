import { randomBytes } from "node:crypto";

import type { BrowserContext, Page } from "@playwright/test";

import {
  isolatedServiceUrl,
  isolatedWorkerUrl,
  urls,
} from "../playwright.config";
import { users } from "../stub/config.ts";
import { devPayrollUrl } from "../../../infra/unmigrated.ts";
import { addAccount, addMember, membersIn } from "./accounts";
import { choose, chooseCountry, pickDate } from "./forms";
import { appIn, apps, bridged, open } from "./frames";
import { archiveTeam, type CoveringTeam, openTeam } from "./operations-teams";
import { expect, signInAtStub, test } from "./test";
import { within } from "./timeouts.ts";
import { addWorker } from "./workers";

// FGA decides which Apps a User sees (ADR 0036): the Shell's sidebar shows
// the gated Apps (Worker, Account, Holidays, Entities, Time, Track, Files, Access and Service) a User may
// view (`can_view` on `app:<slug>`), and Home, Inbox and Settings always.
// Each gated App checks the same in its root: "Not permitted" on a no, and
// the Shell answers 404 for it. alice is an Administrator, by the tuple
// global setup writes; tom owns the seeded Account Brightside Homes; sanne
// is a seeded Worker; paula is a Payroll manager of Acme Construction; lucy
// owns nothing. Time's viewers are the Worker App's, and Track's
// Entities' (ADR 0065). Files' are every Worker, Account Owner and Payroll
// manager, and no Workforce manager for being one (ADR 0111). Their records' tuples come from
// the e2e databases' rebuild, which drains them to the `e2e` store.

async function sidebarOf(page: Page) {
  const nav = apps(page);
  await expect(nav.getByRole("link", { name: "Home" })).toBeVisible();
  return nav.getByRole("link").allTextContents();
}

/**
 * That the Shell answers 404 at `path`, with no frame: as if the App didn't
 * exist. Signed in to the Shell first, so the load gets the Shell's answer,
 * not its sign-in page.
 */
async function expectNotFound(page: Page, path: string) {
  await page.goto(`${urls.shell}/home`);
  await expect(apps(page)).toBeVisible();

  const response = await page.goto(`${urls.shell}${path}`);

  expect(response?.status(), path).toBe(404);
  await expect(page.getByText("Not found", { exact: true })).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
}

/** That Worker says it finds no such Worker at `path`, inside the Shell. */
async function expectWorkerNotFound(page: Page, path: string) {
  await page.goto(`${urls.shell}${path}`);
  await expect(
    appIn(page).getByRole("heading", { name: "Worker not found" }),
  ).toBeVisible();
}

test.describe("an Administrator", () => {
  test("sees every App in the Shell's navigation", async ({ page }) => {
    await page.goto(`${urls.shell}/home`);

    expect(await sidebarOf(page)).toEqual([
      "Home",
      "Worker",
      "Time",
      "Account",
      "Payroll",
      "Files",
      "Holidays",
      "Legal Entities",
      "Track",
      "Access",
      "Service",
    ]);
  });

  test("opens Worker and Account", async ({ page }) => {
    await page.goto(`${urls.shell}/worker`);
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();

    await page.goto(`${urls.shell}/account`);
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Account" }),
    ).toBeVisible();
  });

  test("sees Access in the Shell's navigation", async ({ page }) => {
    await page.goto(`${urls.shell}/home`);

    await expect(
      apps(page).getByRole("link", { name: "Access" }),
    ).toHaveAttribute("href", "/access");
  });

  test("sees Service in the Shell's navigation, and opens it", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    const service = apps(page).getByRole("link", { name: "Service" });
    await expect(service).toHaveAttribute("href", "/service");

    await service.click();

    // The Trails are Service's default page.
    await expect(page).toHaveURL(`${urls.shell}/service`);
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Service" }),
    ).toBeVisible();
    await expect(page).toHaveTitle("Trails");
  });

  test("sees Service pinned to the bottom of the Shell's sidebar", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    const nav = apps(page);
    const footer = nav.locator('[data-sidebar="footer"]');
    const service = footer.getByRole("link", { name: "Service" });
    await expect(service).toBeVisible();

    // Below the main list, at the bottom of the window.
    const serviceBox = await service.boundingBox();
    const accessBox = await nav
      .getByRole("link", { name: "Access" })
      .boundingBox();
    const viewport = page.viewportSize();
    if (!serviceBox || !accessBox || !viewport) {
      throw new Error("not laid out");
    }
    expect(serviceBox.y).toBeGreaterThan(accessBox.y + accessBox.height);
    expect(viewport.height - (serviceBox.y + serviceBox.height)).toBeLessThan(
      24,
    );
  });

  test("sees Access, inert, in an Isolated App's navigation", async ({
    page,
  }) => {
    await page.goto(`${isolatedWorkerUrl}/`);

    await expect(
      apps(page).getByRole("link", { name: "Access" }),
    ).toHaveAttribute("aria-disabled", "true");
  });
});

/** tom's seeded Account, Brightside Homes. */
const brightsideId = "01KHA4R700G65WGGBC6TEJW7C0";

/** priya's seeded Account, Acme Construction, whose Country is GB. */
const acmeId = "01KH2DJ200SHCYE5YWRWCEN6CD";

const profileOf = (page: Page) =>
  appIn(page).getByRole("complementary", { name: "Account" });

test.describe("an Account Owner", () => {
  test.use({ user: "tom" });

  // Every Account Owner sees Entities, read-only for their Accounts' Legal
  // Entities (ADR 0062), Time, as they see Worker, and Track, as they see
  // Entities (ADR 0065). And Files, for their Accounts' files (ADR 0111).
  test("sees Account, Worker, Payroll, Files, Entities, Time and Track, and not Holidays, Access or Service", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);

    expect(await sidebarOf(page)).toEqual([
      "Home",
      "Worker",
      "Time",
      "Account",
      "Payroll",
      "Files",
      "Legal Entities",
      "Track",
    ]);
  });

  // Payroll, an Unmigrated Application (ADR 0041), right after Account: it
  // leaves the Shell, in the same tab, for its address on this stage.
  test("sees Payroll right after Account, leaving the Shell for it", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    const payroll = apps(page).getByRole("link", { name: "Payroll" });

    await expect(payroll).toHaveAttribute("href", devPayrollUrl);
    await expect(payroll).toHaveAttribute("target", "_top");
    await expect(payroll).toHaveAttribute(
      "title",
      "Opens outside the platform",
    );
  });

  test("opens Account, going straight to his one Account, and Worker", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/account`);
    // The profile split: the Account's profile where the list would be, its
    // tabs on the right, and no list, search or way back.
    const app = appIn(page);
    await expect(
      profileOf(page).getByRole("heading", {
        level: 2,
        name: "Brightside Homes",
      }),
    ).toBeVisible();
    await expect(
      app.getByRole("navigation", { name: "Account" }).getByRole("link", {
        name: "Workers",
      }),
    ).toBeVisible();
    await expect(app.getByRole("region", { name: "Accounts" })).toHaveCount(0);
    await expect(app.getByRole("searchbox")).toHaveCount(0);
    await expect(
      app.getByRole("link", { name: "Back to Accounts" }),
    ).toHaveCount(0);

    await profileOf(page).getByRole("link", { name: "Edit" }).click();
    await expect(
      app.getByRole("heading", { name: "Edit Brightside Homes" }),
    ).toBeVisible();
    await expect(
      profileOf(page).getByRole("heading", { name: "Brightside Homes" }),
    ).toBeVisible();

    await page.goto(`${urls.shell}/worker`);
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();
  });

  // The Worker list shows a non-Administrator only the Workers FGA says
  // they may see (ADR 0035): an Account Owner, their Accounts' Workers.
  test("sees only his Account's Workers in Worker's list", async ({ page }) => {
    await page.goto(`${urls.shell}/worker?size=100`);
    const list = appIn(page).getByRole("region", { name: "Workers" });
    const rows = list.getByRole("list").getByRole("link");
    await expect(rows.filter({ hasText: "Luka Kovačević" })).toBeVisible();

    await expect(rows.filter({ hasText: "Sanne Visser" })).toHaveCount(0);
    for (const row of await rows.all()) {
      await expect(row).toContainText("Brightside Homes");
    }
  });

  for (const path of ["/access", "/service", "/holidays"]) {
    test(`gets not found at the Shell URL ${path}`, async ({ page }) => {
      await expectNotFound(page, path);
    });
  }

  test("may Edit their Account, but not Archive it, nor add one", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/account/accounts/${brightsideId}`);
    const pane = profileOf(page);
    await expect(
      pane.getByRole("heading", { name: "Brightside Homes" }),
    ).toBeVisible();

    await expect(pane.getByRole("link", { name: "Edit" })).toBeVisible();
    await expect(pane.getByRole("button", { name: "Archive" })).toHaveCount(0);
    // The App header's Add Account; the Workers tab's "Add Worker" is his
    // to use.
    await expect(
      appIn(page).getByRole("link", { name: "Add Account", exact: true }),
    ).toHaveCount(0);
  });

  test("gets Not found for an Account they don't own", async ({ page }) => {
    await page.goto(`${urls.shell}/account/accounts/${acmeId}`);

    await expect(
      appIn(page).getByRole("heading", { name: "Account not found" }),
    ).toBeVisible();
  });

  test("may Edit and Archive his Account's Worker, moving it only to his Account", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/worker/workers/${lukaWorkerId}`);
    const pane = appIn(page).getByRole("region", { name: "Selected Worker" });
    await expect(
      pane.getByRole("heading", { name: "Luka Kovačević" }),
    ).toBeVisible();

    await expect(pane.getByRole("button", { name: "Archive" })).toBeVisible();
    await pane.getByRole("link", { name: "Edit" }).click();
    await pane.getByRole("combobox", { name: "Account" }).click();
    await expect(appIn(page).getByRole("option")).toHaveText([
      "Choose an Account",
      "Brightside Homes",
    ]);
  });

  // An Account Owner can always add a Worker from their Account: its Workers
  // tab's Add opens Worker's form through the Shell with the Account filled
  // in, and the new Worker is his to see at once.
  test("adds a Worker from his Account's Workers tab, and lands on it", async ({
    page,
  }) => {
    // Sorting after the first seeded Worker, so paging.spec's first page
    // stays the seed's.
    const tag = randomBytes(4).toString("hex");
    const name = `Wren Added ${tag}`;
    await page.goto(`${urls.shell}/account/accounts/${brightsideId}`);
    const app = appIn(page);

    await app.getByRole("link", { name: "Add Worker" }).click();

    await expect(page).toHaveURL(
      `${urls.shell}/worker/workers/new?account=${brightsideId}`,
    );
    await expect(app.getByRole("combobox", { name: "Account" })).toHaveText(
      "Brightside Homes",
    );
    await app.getByRole("textbox", { name: "Name" }).fill(name);
    await app.getByRole("textbox", { name: "Email" }).fill(`${tag}@added.test`);
    await app.getByRole("textbox", { name: "Role" }).fill("Joiner");
    await app.getByRole("textbox", { name: "Location" }).fill("Bristol");
    await choose(app, "Status", "Active");
    await chooseCountry(app, "Portugal");
    await pickDate(app, "Start date", "2026-03-01");
    await app.getByRole("button", { name: "Save" }).click();

    await expect(
      app
        .getByRole("region", { name: "Selected Worker" })
        .getByRole("heading", { name }),
    ).toBeVisible();
    await expect(page).toHaveURL(
      new RegExp(`^${urls.shell}/worker/workers/\\w+$`),
    );
    await expect(
      app
        .getByRole("region", { name: "Workers" })
        .getByRole("link")
        .filter({ hasText: name }),
    ).toBeVisible();
  });

  test("gets Not found for a Worker of an Account he doesn't own", async ({
    page,
  }) => {
    await expectWorkerNotFound(page, `/worker/workers/${sanneWorkerId}`);
  });
});

/** A seeded Worker of Brightside Homes, Luka Kovačević. */
const lukaWorkerId = "01KEDEEB00QN9NMTWKHRHS5RQ9";

/** sanne's seeded Worker, Sanne Visser's. */
const sanneWorkerId = "01KE5Q8600QHD3G5NVDNREMKPT";

const workerProfileOf = (page: Page) =>
  appIn(page).getByRole("complementary", { name: "Worker" });

test.describe("a Worker", () => {
  test.use({ user: "sanne" });

  test("sees Worker, Time and Files, and no other gated App", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);

    expect(await sidebarOf(page)).toEqual(["Home", "Worker", "Time", "Files"]);
  });

  // With exactly one Worker to see, their own, the Worker list goes
  // straight to it (ADR 0035), in the profile split.
  test("opens Worker, landing on their own profile", async ({ page }) => {
    await page.goto(`${urls.shell}/worker`);

    await expect(page).toHaveURL(
      `${urls.shell}/worker/workers/${sanneWorkerId}`,
    );
    // Their profile where the list would be, their tabs on the right, and
    // no list, search, Add or way back.
    const app = appIn(page);
    await expect(
      workerProfileOf(page).getByRole("heading", {
        level: 2,
        name: "Sanne Visser",
      }),
    ).toBeVisible();
    await expect(
      app.getByRole("navigation", { name: "Worker" }).getByRole("link", {
        name: "Changes",
      }),
    ).toBeVisible();
    await expect(app.getByRole("region", { name: "Workers" })).toHaveCount(0);
    await expect(app.getByRole("searchbox")).toHaveCount(0);
    await expect(app.getByRole("link", { name: "Add" })).toHaveCount(0);
    await expect(
      app.getByRole("link", { name: "Back to Workers" }),
    ).toHaveCount(0);
  });

  // Home's own work section (ADR 0108): with no Accounts beside it, it has no
  // heading.
  test("sees only their own work on Home, which links to their record", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    const home = appIn(page);
    const work = home.getByRole("region", { name: "My work" });
    await expect(work.getByText("Sanne Visser")).toBeVisible();
    await expect(home.getByRole("tablist")).toHaveCount(0);
    await expect(home.getByRole("region", { name: "Key figures" })).toHaveCount(
      0,
    );

    await work.getByRole("link", { name: "My Worker record" }).click();

    await expect(page).toHaveURL(
      `${urls.shell}/worker/workers/${sanneWorkerId}`,
    );
    await expect(
      appIn(page).getByRole("heading", { name: "Sanne Visser" }),
    ).toBeVisible();
  });

  test("may only Edit their profile, which names their Account unlinked", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/worker/workers/${sanneWorkerId}`);
    const profile = workerProfileOf(page);
    await expect(
      profile.getByRole("heading", { name: "Sanne Visser" }),
    ).toBeVisible();

    await expect(profile.getByText("Acme Construction")).toBeVisible();
    await expect(
      profile.getByRole("link", { name: "Acme Construction" }),
    ).toHaveCount(0);
    await expect(profile.getByRole("button", { name: "Archive" })).toHaveCount(
      0,
    );
    await profile.getByRole("link", { name: "Edit" }).click();
    // The profile stays on the left, the form on the right.
    const app = appIn(page);
    await expect(
      app.getByRole("heading", { name: "Edit Sanne Visser" }),
    ).toBeVisible();
    await expect(
      profile.getByRole("heading", { name: "Sanne Visser" }),
    ).toBeVisible();
    await expect(app.getByLabel("Email")).not.toBeEditable();
    await expect(app.getByLabel("Account")).not.toBeEditable();
  });

  test("gets not found at Account's Shell URL", async ({ page }) => {
    await expectNotFound(page, "/account");
  });

  test("sees only Home, Worker, Time and Files in an Isolated App's navigation", async ({
    page,
  }) => {
    await page.goto(`${isolatedWorkerUrl}/`);

    const nav = apps(page);
    await expect(nav.getByRole("link", { name: "Worker" })).toBeVisible();
    expect(await nav.getByRole("link").allTextContents()).toEqual([
      "Home",
      "Worker",
      "Time",
      "Files",
    ]);
  });
});

// A Payroll manager sees no Worker, so no Time either, but Entities, so
// Track too (ADR 0065), and Files, for her Account's (ADR 0111).
test.describe("a Payroll manager", () => {
  test.use({ user: "paula" });

  test("sees Files, and neither Worker nor Time", async ({ page }) => {
    await page.goto(`${urls.shell}/home`);

    expect(await sidebarOf(page)).toEqual([
      "Home",
      "Account",
      "Payroll",
      "Files",
      "Legal Entities",
      "Track",
    ]);
  });

  // Acme Construction's, with its Employer of record's, and no Worker of its.
  test("sees her Account's Pay runs and Legal Entities on Home, and no Workers", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    const home = appIn(page);

    const payRuns = home.getByRole("region", { name: "Active Pay runs" });
    await expect(payRuns.getByText("Recipher B.V.")).toBeVisible();
    await expect(payRuns.getByText("Employer of record")).toBeVisible();
    await expect(
      home.getByRole("region", { name: "Entities & Pay groups" }),
    ).toContainText("4 Legal Entities (1 Employer of record)");
    await expect(home.getByText("Brightside Homes, Inc.")).toHaveCount(0);
    await expect(
      home.getByRole("region", { name: "Workforce snapshot" }),
    ).toHaveCount(0);
  });
});

// adam covers GB and AU, so Acme Construction and Granite & Co (ADR 0123).
// Entities and Track don't run in this suite: their own e2e shows what an
// Account team member sees in each.
test.describe("an Account team member", () => {
  test.use({ user: "adam" });

  test("sees Account, Entities and Track, and not Worker, Time, Files or Payroll", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);

    expect(await sidebarOf(page)).toEqual([
      "Home",
      "Account",
      "Legal Entities",
      "Track",
    ]);
  });

  for (const path of ["/worker", "/time", "/files"]) {
    test(`gets not found at the Shell URL ${path}`, async ({ page }) => {
      await expectNotFound(page, path);
    });
  }

  test("finds only his Countries' Accounts, opening one with no Workers tab, to Edit but not Archive", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/account`);
    const app = appIn(page);
    const accounts = app
      .getByRole("region", { name: "Accounts" })
      .getByRole("list")
      .getByRole("link");
    await expect(accounts).toHaveText([/Acme Construction/, /Granite & Co/]);
    await expect(
      app.getByRole("link", { name: "Add Account", exact: true }),
    ).toHaveCount(0);

    await accounts.first().click();

    await expect(page).toHaveURL(
      `${urls.shell}/account/accounts/${acmeId}/legal-entities`,
    );
    await expect(
      app.getByRole("navigation", { name: "Account" }).getByRole("link"),
    ).toHaveText([
      "Legal Entities",
      "Holidays",
      "Notes",
      "Account members",
      "Changes",
    ]);
    const pane = app.getByRole("region", { name: "Selected Account" });
    await expect(pane.getByRole("link", { name: "Edit" })).toBeVisible();
    await expect(pane.getByRole("button", { name: "Archive" })).toHaveCount(0);
  });

  test("gets Not found for an Account in another Country", async ({ page }) => {
    await page.goto(`${urls.shell}/account/accounts/${brightsideId}`);

    await expect(
      appIn(page).getByRole("heading", { name: "Account not found" }),
    ).toBeVisible();
  });

  test("sees his Accounts' Pay runs and Legal Entities on Home, and no Workers", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    const home = appIn(page);

    await expect(home.getByRole("tab")).toHaveText([
      "All Accounts",
      "Acme Construction",
      "Granite & Co",
    ]);
    await expect(
      home.getByRole("region", { name: /^Needs attention/ }),
    ).toContainText("Overdue Pay run");
    const payRuns = home.getByRole("region", { name: "Active Pay runs" });
    await expect(payRuns.getByText("Acme Construction Ltd")).toBeVisible();
    await expect(payRuns.getByText("Employer of record")).toBeVisible();
    await expect(
      home.getByRole("region", { name: "Entities & Pay groups" }),
    ).toContainText("Legal Entities");
    await expect(home.getByText("Brightside Homes, Inc.")).toHaveCount(0);
    for (const name of [
      "Workforce snapshot",
      "Leave to decide",
      "Workers you cover",
    ]) {
      await expect(home.getByRole("region", { name })).toHaveCount(0);
    }
  });
});

/** ines's, and hers alone. No other spec adds an Account in Iceland. */
const icelandTeam: CoveringTeam = {
  id: "01M9E2E000000000000000TM03",
  kind: "account",
  country: "IS",
  members: [users.ines.email],
};

test.describe("an Account team member whose team is Archived and restored", () => {
  test.use({ user: "ines" });

  test("changes an Account in her Country, loses it with every App, and has them back", async ({
    page,
    browser,
  }) => {
    test.slow();
    const name = `Fjord ${randomBytes(4).toString("hex")}`;
    const admin = await browser.newContext();
    await signInAtStub(admin, "alice");
    const accountUrl = await addAccount(await admin.newPage(), {
      name,
      owner: "owner@fjord.test",
      country: "Iceland",
    });
    await admin.close();
    const app = appIn(page);
    const heading = app.getByRole("heading", { name, exact: true });
    const edit = app.getByRole("link", { name: "Edit", exact: true });
    const expectAccess = () =>
      expect(async () => {
        await page.goto(accountUrl);
        await expect(heading).toBeVisible();
        await expect(edit).toBeVisible();
        expect(await sidebarOf(page)).toEqual([
          "Home",
          "Account",
          "Legal Entities",
          "Track",
        ]);
      }).toPass(within(40_000));
    // Restores it too, should a failed attempt have left it Archived.
    await openTeam(icelandTeam);
    await expectAccess();

    await edit.click();
    await expect(app.getByLabel("Owner email")).not.toBeEditable();
    await app.getByRole("spinbutton", { name: "Seats" }).fill("77");
    await app.getByRole("button", { name: /^Save/ }).click();
    await expect(app.getByText("77", { exact: true })).toBeVisible();

    await page.goto(`${accountUrl}/notes`);
    await app.getByRole("textbox", { name: "Add a Note" }).fill("Rang them.");
    await app.getByRole("button", { name: "Add Note" }).click();
    await expect(app.locator("#notes").getByText("Rang them.")).toBeVisible();

    await page.goto(`${accountUrl}/members`);
    await addMember(app, "pay@fjord.test", "Payroll manager");
    await expect(membersIn(app)).toContainText("pay@fjord.test");

    await archiveTeam(icelandTeam);
    // Once the local OpenFGA's 10 s check cache lets go.
    await expect(async () => {
      const response = await page.goto(accountUrl);
      expect(response?.status()).toBe(404);
      await page.goto(`${urls.shell}/home`);
      expect(await sidebarOf(page)).toEqual(["Home"]);
    }).toPass(within(40_000));

    await openTeam(icelandTeam);
    await expectAccess();
  });
});

// helen covers GB and DE (ADR 0123). Time is a stand-in here: its own e2e
// shows what an HR team member sees and does in it.
test.describe("an HR team member", () => {
  test.use({ user: "helen" });

  const theirs = [
    "Callum Reid",
    "Daniel Okafor",
    "Emily Carter",
    "Hannah Price",
    "Jonas Weber",
    "Lena Hoffmann",
    "Oliver Bennett",
    "Priyanka Nair",
  ];

  test("sees Worker and Time, and no other gated App", async ({ page }) => {
    await page.goto(`${urls.shell}/home`);

    expect(await sidebarOf(page)).toEqual(["Home", "Worker", "Time"]);
  });

  for (const path of ["/account", "/entities", "/track", "/files"]) {
    test(`gets not found at the Shell URL ${path}`, async ({ page }) => {
      await expectNotFound(page, path);
    });
  }

  test("finds only the Workers her teams cover, an Unallocated one included, with no Add", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/worker?size=100`);
    const app = appIn(page);
    const rows = app
      .getByRole("region", { name: "Workers" })
      .getByRole("list")
      .getByRole("link");

    await expect(rows).toHaveText(theirs.map((name) => new RegExp(name)));
    await expect(app.getByRole("link", { name: "Add Worker" })).toHaveCount(0);

    await page.goto(`${urls.shell}/worker/workers/new`);
    await expect(
      appIn(page).getByText("Not found", { exact: true }),
    ).toBeVisible();
  });

  test("opens a covered Worker, whose Account she sees but can't open or change", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/worker?size=100`);
    const app = appIn(page);
    await app.getByRole("link", { name: /Emily Carter/ }).click();
    const pane = app.getByRole("region", { name: "Selected Worker" });
    await expect(pane.getByText("Cobalt Facilities")).toBeVisible();
    await expect(
      pane.getByRole("link", { name: "Cobalt Facilities" }),
    ).toHaveCount(0);

    await pane.getByRole("link", { name: "Edit" }).click();

    await expect(app.getByLabel("Email")).toBeEditable();
    for (const field of ["Account", "Pay group"]) {
      await expect(app.getByLabel(field, { exact: true })).not.toBeEditable();
    }
  });

  test("gets Not found for a Worker in another Country", async ({ page }) => {
    await expectWorkerNotFound(page, `/worker/workers/${sanneWorkerId}`);
  });

  test("is told of the same Workers, and no others, by the Assistant", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${urls.shell}/worker`);
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();
    const panel = page.getByRole("region", { name: "Assistant" });
    await open(
      page.locator("header").getByRole("button", { name: "Assistant" }),
      panel,
    );
    const message = panel.getByRole("textbox", { name: "Message" });
    for (const [query, found] of [
      ["hannah", /worker_find_workers found 1\b/],
      ["sanne", /find sanne among those you can see/],
    ] as const) {
      await message.fill(
        `Who is ${query}?\ncall worker_find_workers {"query":"${query}"}`,
      );
      await message.press("Enter");
      await expect(panel.getByText(found)).toBeVisible(within(20_000));
      // It sends nothing while a reply streams.
      await expect(panel.getByTestId("cursor")).toHaveCount(0);
    }
  });

  test("sees on Home the Workers she covers, who's off and what falls to her", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    const home = appIn(page);
    // Her teams share one section, the only one, so with no heading or tabs.
    const section = home.getByRole("region", { name: "Workers you cover" });
    await expect(home.getByRole("tablist")).toHaveCount(0);

    const snapshot = section.getByRole("region", {
      name: "Workforce snapshot",
    });
    await expect(snapshot).toContainText(`${theirs.length} Workers`);
    const starters = snapshot
      .getByRole("list", { name: "Upcoming starters" })
      .getByRole("listitem");
    await expect(starters).toHaveText([
      /Priyanka Nair.*Cobalt Facilities.*United Kingdom/,
      /Hannah Price.*Unallocated.*United Kingdom/,
    ]);
    const leaver = snapshot
      .getByRole("list", { name: "Upcoming leavers" })
      .getByRole("listitem");
    await expect(leaver).toHaveText(/Jonas Weber.*Germany/);

    const off = section.getByRole("region", { name: "Who’s off" });
    await expect(
      off.getByRole("list", { name: "Off today" }).getByRole("listitem"),
    ).toHaveText(/Hannah Price.*Unallocated.*United Kingdom/);
    await expect(
      off.getByRole("list", { name: "Next 14 days" }).getByRole("listitem"),
    ).toHaveText(/Priyanka Nair.*Cobalt Facilities.*United Kingdom/);

    const decide = section.getByRole("region", { name: "Leave to decide" });
    await expect(decide.getByRole("listitem")).toHaveText(
      /Hannah Price.*Unallocated/,
    );
    await expect(
      decide.getByRole("link", { name: "View all in Time" }),
    ).toHaveAttribute("href", /\/team\?list=requests&hr=1$/);

    // Beside any Misassigned Workers.
    const attention = home
      .getByRole("region", { name: /^Needs attention/ })
      .getByRole("listitem");
    await expect(
      attention.filter({ hasText: /Unallocated|HR team/ }),
    ).toHaveText([
      "2 Leave requests for the HR team to decide",
      "5 Missing days on Unallocated Workers’ Timesheets",
      "1 Open Absence among Unallocated Workers",
      "1 Requirement not yet booked among Unallocated Workers",
    ]);
    for (const name of ["Key figures", "Active Pay runs", "My work"]) {
      await expect(home.getByRole("region", { name })).toHaveCount(0);
    }
  });
});

/** hugo's, and his alone. No other spec adds a Worker in Malta. */
const maltaTeam: CoveringTeam = {
  id: "01M9E2E000000000000000TM06",
  kind: "hr",
  country: "MT",
  members: [users.hugo.email],
};

test.describe("an HR team member whose team is Archived and restored", () => {
  test.use({ user: "hugo" });

  test("changes a Worker in his Country, loses them with every App, and has them back", async ({
    page,
    browser,
  }) => {
    test.slow();
    const tag = randomBytes(4).toString("hex");
    const name = `Vella ${tag}`;
    const admin = await browser.newContext();
    await signInAtStub(admin, "alice");
    const adminPage = await admin.newPage();
    const workerUrl = await addWorker(adminPage, {
      name,
      email: `${tag}@vella.test`,
      country: "Malta",
    });
    const app = appIn(page);
    const edit = app.getByRole("link", { name: "Edit", exact: true });
    const expectAccess = () =>
      expect(async () => {
        await page.goto(workerUrl);
        await expect(edit).toBeVisible();
        expect(await sidebarOf(page)).toEqual(["Home", "Worker", "Time"]);
      }).toPass(within(40_000));
    // Restores it too, should a failed attempt have left it Archived.
    await openTeam(maltaTeam);
    await expectAccess();

    await edit.click();
    await app.getByRole("textbox", { name: "Role" }).fill("Lead surveyor");
    await app.getByRole("textbox", { name: "Email" }).fill(`${tag}@new.test`);
    await app.getByRole("button", { name: /^Save/ }).click();
    await expect(app.getByText(`${tag}@new.test`)).toBeVisible();

    await app.getByRole("textbox", { name: "Add a Note" }).fill("Rang them.");
    await app.getByRole("button", { name: "Add Note" }).click();
    await expect(
      app.getByRole("list", { name: "Notes" }).getByText("Rang them."),
    ).toBeVisible();

    await app.getByRole("button", { name: "Archive" }).click();
    await app
      .getByRole("dialog")
      .getByRole("button", { name: "Archive" })
      .click();
    await app.getByRole("button", { name: "Restore" }).click();
    await expect(edit).toBeVisible();

    // Home hears of alice's change with no reload.
    const home = await page.context().newPage();
    await home.goto(`${urls.shell}/home`);
    const snapshot = appIn(home).getByRole("region", {
      name: "Workforce snapshot",
    });
    await expect(snapshot).toContainText("No upcoming starters or leavers");
    await expect(appIn(home).locator(":root")).toHaveAttribute(
      "data-nudges",
      "connected",
      within(10_000),
    );
    const inTenDays = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    await adminPage.goto(`${workerUrl}/edit`);
    const adminApp = appIn(adminPage);
    await pickDate(
      adminApp,
      "Leaving date",
      inTenDays.toISOString().slice(0, 10),
    );
    await adminApp.getByRole("button", { name: /^Save/ }).click();
    await expect(
      snapshot.getByRole("list", { name: "Upcoming leavers" }),
    ).toContainText(name, within(10_000));
    await home.close();
    await admin.close();

    await archiveTeam(maltaTeam);
    // Once the local OpenFGA's 10 s check cache lets go.
    await expect(async () => {
      const response = await page.goto(workerUrl);
      expect(response?.status()).toBe(404);
      await page.goto(`${urls.shell}/home`);
      expect(await sidebarOf(page)).toEqual(["Home"]);
    }).toPass(within(40_000));

    await openTeam(maltaTeam);
    await expectAccess();
  });
});

test.describe("a User who owns nothing", () => {
  test.use({ user: "lucy" });

  test("sees only Home in the Shell's sidebar, and still reaches the Inbox and Settings", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);

    // Not Payroll either: only Account Owners and Administrators see it.
    expect(await sidebarOf(page)).toEqual(["Home"]);
    await expect(
      appIn(page).getByText(
        "You don’t have access to any Workers or Accounts yet.",
      ),
    ).toBeVisible();

    await page.goto(`${urls.shell}/inbox`);
    await expect(
      appIn(page).getByRole("heading", { name: "Inbox" }),
    ).toBeVisible();
    await page.goto(`${urls.shell}/settings`);
    await expect(
      appIn(page).getByRole("heading", { name: "My Information" }),
    ).toBeVisible();
  });

  for (const path of [
    "/worker",
    "/worker/workers",
    "/account",
    "/access",
    "/access/anything",
    "/service",
    "/service/anything",
    "/files",
  ]) {
    test(`gets not found at the Shell URL ${path}, with no frame`, async ({
      page,
    }) => {
      await expectNotFound(page, path);
    });
  }

  test("gets not found at Access's Own URL, through the Bridge", async ({
    page,
  }) => {
    await page.goto(`${urls.access}/anything`);
    const { core } = bridged(page);

    await expect(core.getByText("Not found", { exact: true })).toBeVisible();
    await expect(core.locator("iframe")).toHaveCount(0);
    await expect(page).toHaveURL(`${urls.access}/anything`);
  });

  test("sees Not permitted, saying why, in the Isolated Worker", async ({
    page,
  }) => {
    await page.goto(`${isolatedWorkerUrl}/`);

    await expect(
      page.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    await expect(
      page.getByText("There are no Workers here for you to see."),
    ).toBeVisible();
    expect(await apps(page).getByRole("link").allTextContents()).toEqual([
      "Home",
    ]);
  });

  test("sees Not permitted in the Isolated Service", async ({ page }) => {
    await page.goto(`${isolatedServiceUrl}/`);

    await expect(
      page.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    await expect(
      page.getByText("Only Administrators can use Service."),
    ).toBeVisible();
  });
});

/**
 * Makes the Shell's Session and an App's disagree: the Shell signs in as
 * alice, an Administrator, and then the stub's session becomes bob's, so the
 * App (Access or Service), which hasn't signed in yet, signs in as bob.
 */
async function shellAsAliceAppAsBob(page: Page, context: BrowserContext) {
  await page.goto(`${urls.shell}/home`);
  await expect(
    appIn(page).getByRole("heading", { name: "Home" }),
  ).toBeVisible();
  await signInAtStub(context, "bob");
}

test.describe("a User who isn't an Administrator, reaching Access anyway", () => {
  test("sees Not permitted, and Access still reports its Location", async ({
    page,
    context,
  }) => {
    await shellAsAliceAppAsBob(page, context);

    await page.goto(`${urls.shell}/access?q=a#top`);

    const app = appIn(page);
    await expect(
      app.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    await expect(app.getByTestId("user")).toHaveText("Bob Okafor");
    await expect(page).toHaveTitle("Not permitted");
    await expect(page).toHaveURL(`${urls.shell}/access?q=a#top`);
  });

  test("sees Not permitted, not a 404, at a path Access has no page for", async ({
    page,
    context,
  }) => {
    await shellAsAliceAppAsBob(page, context);

    await page.goto(`${urls.shell}/access/nope`);

    const app = appIn(page);
    await expect(
      app.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    await expect(app.getByText("Not found", { exact: true })).toHaveCount(0);
    await expect(page).toHaveTitle("Not permitted");
    await expect(page).toHaveURL(`${urls.shell}/access/nope`);
  });

  test("still follows the Shell's theme", async ({ page, context }) => {
    await shellAsAliceAppAsBob(page, context);
    await page.goto(`${urls.shell}/access`);
    const app = appIn(page);
    await expect(
      app.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    // Access has hydrated once it has reported its Location.
    await expect(page).toHaveTitle("Not permitted");

    const header = page.locator("header");
    await expect(async () => {
      await header
        .getByRole("button", { name: "Switch to dark theme" })
        .click({ timeout: 1000 });
      await expect(
        header.getByRole("button", { name: "Switch to light theme" }),
      ).toBeVisible({ timeout: 1000 });
    }).toPass();

    await expect(app.locator("html")).toHaveClass(/\bdark\b/);
  });
});

test.describe("a User who isn't an Administrator, reaching Service anyway", () => {
  test("sees Not permitted, and Service still reports its Location", async ({
    page,
    context,
  }) => {
    await shellAsAliceAppAsBob(page, context);

    await page.goto(`${urls.shell}/service?q=a#top`);

    const app = appIn(page);
    await expect(
      app.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    await expect(
      app.getByText("Only Administrators can use Service."),
    ).toBeVisible();
    await expect(app.getByTestId("user")).toHaveText("Bob Okafor");
    await expect(page).toHaveTitle("Not permitted");
    await expect(page).toHaveURL(`${urls.shell}/service?q=a#top`);
  });

  test("sees Not permitted, not a 404, at a path Service has no page for", async ({
    page,
    context,
  }) => {
    await shellAsAliceAppAsBob(page, context);

    await page.goto(`${urls.shell}/service/nope`);

    const app = appIn(page);
    await expect(
      app.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    await expect(app.getByText("Not found", { exact: true })).toHaveCount(0);
    await expect(page).toHaveTitle("Not permitted");
    await expect(page).toHaveURL(`${urls.shell}/service/nope`);
  });

  test("still follows the Shell's theme", async ({ page, context }) => {
    await shellAsAliceAppAsBob(page, context);
    await page.goto(`${urls.shell}/service`);
    const app = appIn(page);
    await expect(
      app.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    // Service has hydrated once it has reported its Location.
    await expect(page).toHaveTitle("Not permitted");

    const header = page.locator("header");
    await expect(async () => {
      await header
        .getByRole("button", { name: "Switch to dark theme" })
        .click({ timeout: 1000 });
      await expect(
        header.getByRole("button", { name: "Switch to light theme" }),
      ).toBeVisible({ timeout: 1000 });
    }).toPass();

    await expect(app.locator("html")).toHaveClass(/\bdark\b/);
  });
});
