import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { noCarryOver } from "../lib/policies";
import { renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";

// Broken Limits in the warnings while booking, deciding and recording,
// after what's left, and never refusing. The Default gives Annual leave
// France's most in one Block in Time's days, 24, and so much Allowance
// that nothing else warns. Sanne Visser works Monday to Friday.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());

const sanne = seededWorkers.find(({ name }) => name === "Sanne Visser")!;
const today = "2026-06-15";
let annual = "";

const line = "3 Aug – 11 Sep is 30 days in one Block, more than 24 days";

beforeAll(async () => {
  const { id } = await policies.defaultPolicy();
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Annual leave was refused");
  annual = added.value.id;
  await policies.setPolicyType(
    id,
    annual,
    {
      approval: true,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 100,
        carryOver: noCarryOver,
        schedulingRules: [
          { kind: "mostInOneBlock", length: { amount: 24, unit: "days" } },
        ],
      },
    },
    setUpDay,
  );
});

/** Sanne's Annual leave from `firstDay` to `lastDay`, asked for, then in `state`. */
async function asked(
  firstDay: string,
  lastDay: string,
  state: "requested" | "approved",
) {
  const result = await timeOff.addTimeOff(
    {
      workerId: sanne.id,
      typeId: annual,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    today,
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  await owner
    .updateTable("timeOff")
    .set({ state })
    .where("id", "=", result.value.id)
    .execute();
  return result.value;
}

/** Cancels all of Sanne's Time off, for the next test. */
const withdraw = async () => {
  await owner
    .updateTable("timeOff")
    .set({ state: "cancelled" })
    .where("workerId", "=", sanne.id)
    .execute();
};

afterEach(async () => {
  cleanup();
  await withdraw();
});

const ownerOf = {
  email: sanne.email,
  grants: { [`worker:${sanne.id}`]: ["can_view", "owner"] } as Grants,
  policies,
  timeOff,
  today,
};

const approver = {
  email: "approver@example.com",
  grants: {
    [`worker:${sanne.id}`]: [
      "can_view",
      "account_approver",
      "can_manage_time",
      "can_decide_time",
    ],
  } as Grants,
  policies,
  timeOff,
  today,
};

/** The day on the calendar whose label starts with `day`. */
const dayButton = async (day: string) =>
  (await screen.findAllByLabelText(new RegExp(`^${day}:`)))[0]!;

/** Clicks a first and a last day on the calendar, and gives the form. */
async function pick(first: string, last: string) {
  fireEvent.click(await dayButton(first));
  fireEvent.click(await dayButton(last));
  return within(await screen.findByRole("form", { name: "Time off" }));
}

/** The warnings' lines, amber, in a form's "What it counts". */
const warnings = (form: ReturnType<typeof within>) =>
  form
    .getByRole("region", { name: "What it counts" })
    .querySelectorAll(".text-amber-700");

describe("booking", () => {
  it("lists a Limit the Time off asked for breaks by touching an existing Block, and still requests it", async () => {
    // 15 Working days Approved, then 15 more asked for, touching them.
    await asked("2026-08-03", "2026-08-21", "approved");
    renderAt(`/my-time-off/2026`, data, ownerOf);

    const form = await pick(
      "Monday 24 August 2026",
      "Friday 11 September 2026",
    );
    expect([...warnings(form)].map(({ textContent }) => textContent)).toEqual([
      line,
    ]);
    fireEvent.click(form.getByRole("button", { name: "Request leave" }));
    expect(
      await screen.findByLabelText(
        "Monday 24 August 2026: Working day, Annual leave (Requested)",
      ),
    ).toBeInTheDocument();
  });

  it("says nothing of Time off asked for that keeps to the Limits", async () => {
    renderAt(`/my-time-off/2026`, data, ownerOf);

    const form = await pick(
      "Monday 24 August 2026",
      "Friday 11 September 2026",
    );
    expect(warnings(form)).toHaveLength(0);
  });
});

describe("recording", () => {
  it("lists the Limit for the Approver recording, and records it", async () => {
    await asked("2026-08-03", "2026-08-21", "approved");
    renderAt(`/team/${sanne.id}/2026`, data, approver);

    const form = await pick(
      "Monday 24 August 2026",
      "Friday 11 September 2026",
    );
    expect([...warnings(form)].map(({ textContent }) => textContent)).toEqual([
      line,
    ]);
    fireEvent.click(form.getByRole("button", { name: "Record leave" }));
    expect(
      await screen.findByLabelText(
        "Monday 24 August 2026: Working day, Annual leave (Approved)",
      ),
    ).toBeInTheDocument();
  });
});

describe("deciding", () => {
  it("lists the Limit a Requested piece growing an agreed Block breaks, approving it agreeing to it, in one click", async () => {
    await asked("2026-08-03", "2026-08-21", "approved");
    const grown = await asked("2026-08-24", "2026-09-11", "requested");
    renderAt(`/team/${sanne.id}/2026`, data, approver);

    const card = within(
      await screen.findByRole("article", { name: /Annual leave/ }),
    );
    expect(
      within(
        card.getByRole("group", { name: "1 thing approving it agrees to" }),
      ).getByText(line),
    ).toBeVisible();
    // And where the Approver opens it.
    cleanup();
    renderAt(`/team/${sanne.id}/2026?timeoff=${grown.id}`, data, approver);
    const dialog = within(
      await screen.findByRole("dialog", { name: "Time off" }),
    );
    expect(
      within(dialog.getByRole("list", { name: "Limits" })).getByText(line),
    ).toHaveTextContent(`${line} · approving it agrees to it`);

    cleanup();
    renderAt(`/team/${sanne.id}/2026`, data, approver);
    fireEvent.click(
      within(
        await screen.findByRole("article", { name: /Annual leave/ }),
      ).getByRole("button", { name: "Approve" }),
    );
    expect(
      await screen.findByLabelText(
        "Monday 24 August 2026: Working day, Annual leave (Approved)",
      ),
    ).toBeInTheDocument();
  });

  it("lists the Limit a Requested piece far past the Leave year shown breaks", async () => {
    await asked("2028-08-07", "2028-09-15", "requested");
    renderAt(`/team/${sanne.id}/2026`, data, approver);

    const card = within(
      await screen.findByRole("article", { name: /Annual leave/ }),
    );
    expect(
      within(
        card.getByRole("group", { name: / approving it agrees to$/ }),
      ).getByText("7 Aug – 15 Sep is 30 days in one Block, more than 24 days"),
    ).toBeVisible();
  });
});
