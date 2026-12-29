import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { sql } from "kysely";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import type { TypeSettings } from "../lib/policies";
import type { RollingSetting } from "../lib/rolling-setting";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";

// Asking for leave of a Type counted per Rolling period (ADR 0103), in the
// form and on the request's card in Team: Carer's leave, 5 days in any 12
// months, in the Default Policy. Going over is warned of, never refused.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const approver = createTimeOffData(db, alice, memoryPublisher());
const oliver = seededWorkers.find(({ name }) => name === "Oliver Bennett")!;
const own = createTimeOffData(
  db,
  { id: "auth0|oliver", name: oliver.name, email: oliver.email },
  memoryPublisher(),
);
const today = "2027-06-14";

const settings = (setting: Partial<RollingSetting> = {}): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "rolling",
    unit: "days",
    allowance: 5,
    length: { count: 12, unit: "months" },
    runs: "backward",
    proRate: true,
    ...setting,
  },
});

let carers: string;
const setTo = async (policyId: string, to: TypeSettings) => {
  const set = await policies.setPolicyType(policyId, carers, to, setUpDay);
  if (!set.ok) throw new Error(JSON.stringify(set));
};

beforeAll(async () => {
  const added = await policies.addType({
    name: "Carer’s leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Carer’s leave was refused");
  carers = added.value.id;
});

beforeEach(async () => {
  await sql`truncate time_off cascade`.execute(owner);
  await setTo((await policies.defaultPolicy()).id, settings());
});

/** Oliver's Carer's leave from `firstDay` to `lastDay`, Approved unless `asked`. */
async function leave(firstDay: string, lastDay = firstDay, asked = false) {
  const added = await own.addTimeOff(
    {
      workerId: oliver.id,
      typeId: carers,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    today,
  );
  if (!added.ok) throw new Error(JSON.stringify(added));
  if (!asked) {
    const decided = await approver.decideTimeOff(
      { id: added.value.id, workerId: oliver.id, decision: "approved" },
      today,
    );
    if (!decided.ok) throw new Error(JSON.stringify(decided));
  }
  return added.value.id;
}

const asOliver = {
  email: oliver.email,
  grants: { [`worker:${oliver.id}`]: ["can_view", "owner"] } as Grants,
  policies,
  timeOff: own,
  today,
};
const asApprover = {
  email: alice.email,
  grants: {
    [`worker:${oliver.id}`]: [
      "can_view",
      "account_approver",
      "can_manage_time",
      "can_decide_time",
    ],
  } as Grants,
  policies,
  timeOff: approver,
  today,
};

/** What the form says it counts, asking from `first` to `last` in 2027. */
async function asking(
  first: string,
  last: string,
  { url = "/my-time-off/2027", as = asOliver } = {},
) {
  cleanup();
  renderAt(url, data, as);
  for (const day of [first, last]) {
    fireEvent.click(await screen.findByLabelText(new RegExp(`^${day}:`)));
  }
  const form = within(await screen.findByRole("form", { name: "Time off" }));
  await chooseOption(form, "Type", /^Carer’s leave/);
  return form;
}
const countsIn = (form: Awaited<ReturnType<typeof asking>>) =>
  form.getByRole("region", { name: "What it counts" });

describe("the form for such a Type", () => {
  it("says what could be taken that day and what it counts, and how many days are over, refusing nothing", async () => {
    await leave("2026-08-03", "2026-08-05");

    // Three used, none back by then.
    let form = await asking("Monday 5 July 2027", "Tuesday 6 July 2027");
    expect(countsIn(form)).toHaveTextContent("Counts 2 days");
    expect(countsIn(form)).toHaveTextContent(
      "On 5 Jul 2027, 2 days could be taken.",
    );
    expect(countsIn(form)).not.toHaveTextContent(/\bover\b|rolling/i);

    form = await asking("Monday 5 July 2027", "Thursday 8 July 2027");
    expect(countsIn(form)).toHaveTextContent("Counts 4 days");
    expect(
      within(countsIn(form)).getByText(
        "2 days over the 5 days given in any 12 months: 7–8 Jul 2027.",
      ),
    ).toHaveClass("text-amber-700");
    expect(form.getByRole("button", { name: "Request leave" })).toBeEnabled();

    // Two of the three back by 4 Aug.
    form = await asking("Wednesday 4 August 2027", "Wednesday 4 August 2027");
    expect(countsIn(form)).toHaveTextContent(
      "On 4 Aug 2027, 4 days could be taken.",
    );
  });

  it("names the later leave it would put over, Approved or Requested, whichever Leave year holds it", async () => {
    await leave("2028-01-10", "2028-01-12");
    await leave("2028-02-07", "2028-02-08", true);

    const form = await asking(
      "Monday 6 September 2027",
      "Thursday 9 September 2027",
    );

    const counts = countsIn(form);
    expect(counts).toHaveTextContent("On 6 Sep 2027, 0 days could be taken.");
    expect(counts).toHaveTextContent(
      "Puts leave already Approved over too: 11–12 Jan 2028.",
    );
    expect(counts).toHaveTextContent(
      "Puts leave already Requested over too: 7–8 Feb 2028.",
    );
    expect(counts).not.toHaveTextContent("given in any");
  });

  it("records leave that needs no approval, never calling it absence", async () => {
    await setTo((await policies.defaultPolicy()).id, {
      ...settings(),
      approval: false,
    });

    const form = await asking("Monday 5 July 2027", "Monday 5 July 2027");

    expect(form.getByRole("button", { name: "Record leave" })).toBeEnabled();
  });

  it("warns an Approver recording it the same", async () => {
    await leave("2027-08-02", "2027-08-04");

    const form = await asking("Monday 5 July 2027", "Wednesday 7 July 2027", {
      url: `/team/${oliver.id}/time-off/2027`,
      as: asApprover,
    });

    expect(countsIn(form)).toHaveTextContent(
      "On 5 Jul 2027, 2 days could be taken.",
    );
    expect(countsIn(form)).toHaveTextContent(
      "Puts leave already Approved over too: 4 Aug 2027.",
    );
    expect(form.getByRole("button", { name: "Record leave" })).toBeEnabled();
  });
});

describe("the form for a Type counted from the first day taken", () => {
  beforeEach(async () => {
    await setTo(
      (await policies.defaultPolicy()).id,
      settings({ runs: "forward" }),
    );
  });

  it("says how much falls in each period, and when it starts a new one", async () => {
    // To 5 July 2027.
    await leave("2026-07-06", "2026-07-08");

    const form = await asking("Friday 2 July 2027", "Wednesday 7 July 2027");

    const counts = countsIn(form);
    expect(counts).toHaveTextContent(
      "2 days in the 12 months 6 Jul 2026 – 5 Jul 2027, leaving 0 days.",
    );
    expect(counts).toHaveTextContent(
      "2 days in the 12 months 6 Jul 2027 – 5 Jul 2028, leaving 3 days.",
    );
    expect(counts).toHaveTextContent("Starts a new 12 months on 6 Jul 2027.");
    expect(counts).not.toHaveTextContent(/could be taken|\bover\b|rolling/i);
  });

  it("names the leave already there that starting one sooner puts over, on the request's card too", async () => {
    await leave("2028-01-10", "2028-01-13");
    const said = [
      "Starts a new 12 months on 6 Sep 2027, not 10 Jan 2028.",
      "Puts leave already Approved over too: 13 Jan 2028.",
    ];

    const form = await asking(
      "Monday 6 September 2027",
      "Tuesday 7 September 2027",
    );
    for (const line of said) expect(countsIn(form)).toHaveTextContent(line);
    expect(form.getByRole("button", { name: "Request leave" })).toBeEnabled();

    await leave("2027-09-06", "2027-09-07", true);
    cleanup();
    renderAt(`/team/${oliver.id}`, data, asApprover);
    const agreed = await screen.findByRole("group", {
      name: "1 thing approving it agrees to",
    });
    for (const line of said) expect(agreed).toHaveTextContent(line);
    expect(agreed).toHaveTextContent(
      "2 days in the 12 months 6 Sep 2027 – 5 Sep 2028, left: 1 day → 1 day over",
    );
  });
});

describe("a request of such a Type in Team", () => {
  /** What approving each request agrees to. */
  const agreeing = async () => {
    cleanup();
    renderAt(`/team/${oliver.id}`, data, asApprover);
    return screen.findAllByRole("group", {
      name: /approving it agrees to$|^Within what they have$/,
    });
  };

  it("is within what they have, with what's left before and after, until it puts something over", async () => {
    await leave("2026-08-03", "2026-08-05");
    await leave("2027-07-05", "2027-07-05", true);

    const [alone, ...others] = await agreeing();
    expect(others).toEqual([]);
    expect(alone).toHaveAccessibleName("Within what they have");
    expect(alone).toHaveTextContent("Left on 5 Jul 2027: 2 days → 1 day");
  });

  it("lists its own days over", async () => {
    await leave("2026-08-03", "2026-08-05");
    await leave("2027-07-05", "2027-07-08", true);

    const [agreed] = await agreeing();
    expect(agreed).toHaveAccessibleName("1 thing approving it agrees to");
    expect(agreed).toHaveTextContent(
      "2 days over the 5 days given in any 12 months: 7–8 Jul 2027.",
    );
    expect(agreed).toHaveTextContent(
      "Left on 5 Jul 2027: 2 days → 2 days over",
    );
  });

  it("lists other leave it puts over, and says so on that request's card too", async () => {
    await leave("2027-08-02", "2027-08-04");
    await leave("2027-07-05", "2027-07-06", true);
    await leave("2027-09-06", "2027-09-06", true);

    const [earlier, later] = await agreeing();
    expect(earlier).toHaveAccessibleName("1 thing approving it agrees to");
    expect(earlier).toHaveTextContent(
      "Puts leave already Requested over too: 6 Sep 2027.",
    );
    expect(later).toHaveTextContent(
      "1 day over the 5 days given in any 12 months: 6 Sep 2027.",
    );
  });
});
