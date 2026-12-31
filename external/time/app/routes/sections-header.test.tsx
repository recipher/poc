import type { RouteConfigEntry } from "@react-router/dev/routes";
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { administratorGrants } from "@poc/fga/testing";
import { screen } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createApprovalsData } from "../data/approvals.server";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimesheetData } from "../data/timesheet.server";
import { createTimeData } from "../data/workers.server";
import { createWorkingPatternsData } from "../data/working-patterns.server";
import { insertYearlyAddition } from "../data/yearly-additions.server";
import routes from "../routes";
import { renderAt } from "../test/render";

// Each of Time's Section pages draws its own App header (`TimeHeader`), as
// My time off's action is the page's own. This guards against a new page
// under the Sections' layout that forgets it.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());
const workingPatterns = createWorkingPatternsData(db, alice, memoryPublisher());

const sanne = seededWorkers.find(({ name }) => name === "Sanne Visser")!;
/** sanne, a Worker with an Optional Timesheet, who has My timesheet. */
const worker = {
  email: sanne.email,
  grants: { [`worker:${sanne.id}`]: ["can_view", "owner"] },
  timesheet: createTimesheetData(
    db,
    { id: "auth0|sanne", name: sanne.name, email: sanne.email },
    memoryPublisher<TimeEvent>(),
  ),
};
/** alice, an Administrator, who has Team, Policies and Entitlements. */
const administrator = {
  email: alice.email,
  grants: administratorGrants(),
};

/** A Yearly addition of sanne's, whose History has a page. */
const yearlyAdditionId = await (async () => {
  const type = await policies.addType({ name: "Extra", family: "leave" });
  if (!type.ok) throw new Error("The Type was refused");
  const { id } = await db.transaction().execute((trx) =>
    insertYearlyAddition(
      trx,
      {
        workerId: sanne.id,
        typeId: type.value.id,
        country: sanne.country,
        days: 1,
        firstYearStart: "2026-01-01",
        lastYearStart: null,
        reason: "Extra days by law",
      },
      alice,
    ),
  );
  return id;
})();

beforeAll(async () => {
  const existing = await policies.policyAt({
    country: "NL",
    region: null,
    accountId: null,
  });
  const id = existing
    ? existing.id
    : await policies
        .addPolicy({ country: "NL", region: null, accountId: null })
        .then((added) => {
          if (!added.ok) throw new Error("NL was refused");
          return added.value.id;
        });
  const set = await policies.setTimesheet(id, { state: "optional" });
  if (!set.ok) throw new Error("NL's Timesheet was refused");
});

/** Each page under the Sections' layout, by its path, at a URL and as a User who has it. */
const pages = {
  "my-time-off/working-pattern": ["/my-time-off/working-pattern", worker],
  "my-time-off/:year?": ["/my-time-off", worker],
  "my-timesheet": ["/my-timesheet", worker],
  team: ["/team", administrator],
  approvals: ["/approvals", administrator],
  policies: ["/policies", administrator],
  "policies/set-up/:country/:accountId?": [
    "/policies/set-up/JP",
    administrator,
  ],
  "policies/set-up/:country/regions/:region/:accountId?": [
    "/policies/set-up/US/regions/US-CA",
    administrator,
  ],
  "policies/templates": ["/policies/templates", administrator],
  "policies/templates/:country": ["/policies/templates/JP", administrator],
  "policies/templates/:country/regions/:region": [
    "/policies/templates/US/regions/US-CA",
    administrator,
  ],
  entitlements: ["/entitlements", administrator],
  "entitlements/yearly-additions/:id": [
    `/entitlements/yearly-additions/${yearlyAdditionId}`,
    administrator,
  ],
} as const;

/** The paths of the pages `app/routes.ts` puts under the Sections' layout. */
function sectionPages(entries: RouteConfigEntry[]): string[] {
  const layout = entries.find(({ file }) => file === "routes/sections.tsx");
  return (layout?.children ?? []).map(({ path }) => path ?? "");
}

describe("each Section's page", () => {
  it("is one this checks, so a new one gets checked too", async () => {
    expect(sectionPages(await routes).sort()).toEqual(
      Object.keys(pages).sort(),
    );
  });

  it.each(Object.entries(pages))(
    "%s opens with Time's App header",
    async (_, [url, user]) => {
      renderAt(url, data, {
        ...user,
        policies,
        approvals: createApprovalsData(db, alice, memoryPublisher()),
        timeOff,
        entitlements,
        workingPatterns,
      });

      expect(
        await screen.findByRole("heading", { name: "Time", level: 1 }),
      ).toBeVisible();
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    },
  );
});
