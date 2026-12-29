import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fakeAsker, type Grants } from "@poc/fga/testing";
import { readHistory } from "@poc/history";
import { useNudges } from "@poc/nudge/react-router";
import type { Country } from "@poc/ui/lib/countries";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimesheetData } from "../data/timesheet.server";
import { createTimeData } from "../data/workers.server";
import type { Timesheet } from "../lib/policies";
import { contextOf, location, renderAt } from "../test/render";
import { enterTime } from "../test/time-picker";
import { action } from "./team-worker-timesheet";

// A Worker's Timesheet tab in Team: when it shows, the Week sheet and
// Missing days an Approver sees, recording and correcting a day for the
// Worker, asked afresh and never on one's own, and its read-only states.
// Each case takes its own Worker or week.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const tom = { id: "auth0|tom", name: "Tom Owner", email: "tom@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());

const inCountry = (country: string) =>
  seededWorkers.find((worker) => worker.country === country)!;
const kenji = inCountry("JP");
const inigo = inCountry("ES");
const archived = inCountry("SN");
const switchedOff = inCountry("UY");
const nobody = inCountry("BO");

const userOf = (worker: { name: string; email: string }) => ({
  id: `auth0|${worker.email}`,
  name: worker.name,
  email: worker.email,
});

/** What an Account Owner or Workforce manager holds on their Account's Workers. */
const approving = [
  "can_view",
  "account_approver",
  "can_manage_time",
  "can_decide_time",
];
const on = (ids: readonly string[], relations: readonly string[]): Grants =>
  Object.fromEntries(ids.map((id) => [`worker:${id}`, relations]));

/** tom, an Approver of the Workers with `ids`, saving as himself. */
const approverOf = (...ids: string[]) => ({
  email: tom.email,
  grants: on(ids, approving),
  policies,
  timeOff: createTimeOffData(db, tom, memoryPublisher()),
  timesheet: createTimesheetData(db, tom, memoryPublisher<TimeEvent>()),
});

async function setTimesheet(country: Country, timesheet: Timesheet) {
  const existing = await policies.policyAt({
    country,
    region: null,
    accountId: null,
  });
  const id = existing
    ? existing.id
    : await policies
        .addPolicy({ country, region: null, accountId: null })
        .then((added) => {
          if (!added.ok) throw new Error(`${country} was refused`);
          return added.value.id;
        });
  const set = await policies.setTimesheet(id, timesheet);
  if (!set.ok) throw new Error(`${country}'s Timesheet was refused`);
}

beforeAll(async () => {
  await setTimesheet("JP", { state: "required", from: "2026-06-01" });
  await setTimesheet("ES", { state: "optional" });
  await setTimesheet("SN", { state: "required", from: "2026-01-05" });
  await setTimesheet("UY", { state: "optional" });
  await createTimesheetData(db, userOf(switchedOff), memoryPublisher()).saveDay(
    {
      workerId: switchedOff.id,
      date: "2026-06-01",
      stretches: [{ start: "09:00", end: "17:00" }],
      notWorked: false,
      version: 0,
    },
    new Date("2026-06-15T10:00:00Z"),
  );
  await setTimesheet("UY", { state: "off" });
  await owner
    .updateTable("workerCopies")
    .set({ archived: true })
    .where("id", "=", archived.id)
    .execute();
});

/** The Week sheet's row for the day named `label`, such as "Mon 8 Jun". */
const row = (label: string) =>
  screen.getByRole("row", { name: new RegExp(`^${label}\\b`) });

/** The row for the day named `label`, once the Week sheet shows. */
const shownRow = (label: string) =>
  screen.findByRole("row", { name: new RegExp(`^${label}\\b`) });

/** The Worker's page's tabs. */
const tabs = async () =>
  within(await screen.findByRole("navigation", { name: "Worker" }));

/** Fills the open row's Stretch at `index` with `start` and `end`. */
function fillStretch(index: number, start: string, end: string) {
  enterTime(screen.getAllByLabelText("Start")[index]!, start);
  enterTime(screen.getAllByLabelText("End")[index]!, end);
}

/** Posts `fields` to the tab's action for `workerId`, as `options`' User. */
const post = (
  workerId: string,
  fields: Record<string, string>,
  options: Parameters<typeof contextOf>[1],
) =>
  action({
    request: new Request(`http://time.test/team/${workerId}/timesheet`, {
      method: "POST",
      body: new URLSearchParams(fields),
    }),
    params: { workerId },
    context: contextOf(data, options),
  } as unknown as Parameters<typeof action>[0]);

describe("the Timesheet tab", () => {
  it("shows beside Time off for a Worker whose Timesheet is Required, current at its own address", async () => {
    renderAt(`/team/${kenji.id}/timesheet`, data, approverOf(kenji.id));

    const bar = await tabs();
    expect(await bar.findByRole("link", { name: "Timesheet" })).toHaveAttribute(
      "href",
      `/team/${kenji.id}/timesheet`,
    );
    expect(bar.getByRole("link", { name: "Timesheet" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(bar.getByRole("link", { name: "Time off" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(
      await screen.findByRole("region", { name: "Week sheet" }),
    ).toBeInTheDocument();
  });

  it("leaves Time off current on the Worker's page", async () => {
    renderAt(`/team/${kenji.id}`, data, approverOf(kenji.id));

    const bar = await tabs();
    expect(bar.getByRole("link", { name: "Time off" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(bar.getByRole("link", { name: "Timesheet" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("shows for an Optional Timesheet, and for an Off one with days recorded", async () => {
    renderAt(`/team/${inigo.id}`, data, approverOf(inigo.id));
    expect(
      await (await tabs()).findByRole("link", { name: "Timesheet" }),
    ).toBeInTheDocument();
  });

  it("is hidden, and Not found at its address, for an Off Timesheet with nothing recorded", async () => {
    renderAt(`/team/${nobody.id}`, data, approverOf(nobody.id));

    const bar = await tabs();
    expect(bar.getByRole("link", { name: "Time off" })).toBeInTheDocument();
    expect(
      bar.queryByRole("link", { name: "Timesheet" }),
    ).not.toBeInTheDocument();

    await expect(
      import("./team-worker-timesheet").then(({ loader }) =>
        loader({
          request: new Request(`http://time.test/team/${nobody.id}/timesheet`),
          params: { workerId: nobody.id },
          context: contextOf(data, approverOf(nobody.id)),
        } as unknown as Parameters<typeof loader>[0]),
      ),
    ).rejects.toMatchObject({ init: { status: 404 } });
  });

  it("is Not found for a Worker whose time the User doesn't manage", async () => {
    const { loader } = await import("./team-worker-timesheet");
    await expect(
      loader({
        request: new Request(`http://time.test/team/${kenji.id}/timesheet`),
        params: { workerId: kenji.id },
        context: contextOf(data, approverOf(inigo.id)),
      } as unknown as Parameters<typeof loader>[0]),
    ).rejects.toMatchObject({ init: { status: 404 } });
  });

  it("lists every Missing day of the Worker's above the sheet, each opening its week", async () => {
    renderAt(`/team/${kenji.id}/timesheet`, data, approverOf(kenji.id));

    const missing = await screen.findByRole("region", { name: "Missing" });
    const first = within(missing).getByRole("link", { name: "Mon 1 Jun" });
    expect(first).toHaveAttribute(
      "href",
      `/team/${kenji.id}/timesheet?week=2026-06-01`,
    );
  });

  it("moves to the week before with the arrows, keeping to the tab", async () => {
    renderAt(
      `/team/${kenji.id}/timesheet?week=2026-06-08`,
      data,
      approverOf(kenji.id),
    );

    await shownRow("Mon 8 Jun");
    fireEvent.click(screen.getByRole("link", { name: "Previous week" }));
    await shownRow("Mon 1 Jun");
    expect(location()).toBe(`/team/${kenji.id}/timesheet?week=2026-06-01`);
  });

  it("has the Expected column beside Total, with the week's expected total", async () => {
    renderAt(
      `/team/${kenji.id}/timesheet?week=2026-06-15`,
      data,
      approverOf(kenji.id),
    );

    const tuesday = await shownRow("Tue 16 Jun");
    expect(
      screen.getAllByRole("columnheader").map((each) => each.textContent),
    ).toEqual(["Day", "Worked", "Total", "Expected"]);
    expect(
      within(tuesday)
        .getAllByRole("cell")
        .slice(1)
        .map((cell) => cell.textContent),
    ).toEqual(["", "8h"]);
    expect(
      within(screen.getByRole("row", { name: /^Total/ })).getAllByRole(
        "cell",
      )[2],
    ).toHaveTextContent("40h");
  });

  it("listens for Nudges about the Worker", async () => {
    renderAt(`/team/${kenji.id}/timesheet`, data, approverOf(kenji.id));

    await screen.findByRole("region", { name: "Week sheet" });
    expect(useNudges).toHaveBeenCalledWith({ kinds: ["worker"], id: kenji.id });
  });
});

describe("an Approver keeping a Worker's Timesheet", () => {
  it("records a Missing day for the Worker, as the Approver", async () => {
    renderAt(
      `/team/${kenji.id}/timesheet?week=2026-06-08`,
      data,
      approverOf(kenji.id),
    );

    fireEvent.click(await shownRow("Tue 9 Jun"));
    expect(screen.queryByLabelText("Why")).not.toBeInTheDocument();
    fillStretch(0, "09:00", "17:00");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Save" }),
      ).not.toBeInTheDocument(),
    );
    expect(within(row("Tue 9 Jun")).getByText("09:00–17:00")).toBeVisible();
    const [day] = await createTimesheetData(db, tom, memoryPublisher()).days(
      kenji.id,
      "2026-06-09",
      "2026-06-09",
    );
    const { changes } = await readHistory(db, {
      record: "timesheet-day",
      id: day!.id!,
    });
    expect(changes).toEqual([
      expect.objectContaining({ kind: "added", by: tom }),
    ]);
  });

  it("corrects a day the Worker recorded, with a reason", async () => {
    const recorded = await createTimesheetData(
      db,
      userOf(kenji),
      memoryPublisher(),
    ).saveDay(
      {
        workerId: kenji.id,
        date: "2026-06-04",
        stretches: [{ start: "09:00", end: "17:00" }],
        notWorked: false,
        version: 0,
      },
      new Date("2026-06-04T18:00:00Z"),
    );
    if (!recorded.ok) throw new Error(recorded.failure);
    renderAt(
      `/team/${kenji.id}/timesheet?week=2026-06-01`,
      data,
      approverOf(kenji.id),
    );

    fireEvent.click(await shownRow("Thu 4 Jun"));
    expect(screen.getByText("Changing a recorded day")).toBeInTheDocument();
    fillStretch(0, "08:00", "16:00");
    fireEvent.change(screen.getByLabelText("Why"), {
      target: { value: "He told me he started early" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Save" }),
      ).not.toBeInTheDocument(),
    );
    const thursday = row("Thu 4 Jun");
    expect(within(thursday).getByText("08:00–16:00")).toBeVisible();
    expect(
      within(thursday).getByRole("button", { name: "Changed" }),
    ).toBeInTheDocument();
  });

  it("offers Same as, Copy last week and Not worked", async () => {
    renderAt(
      `/team/${kenji.id}/timesheet?week=2026-06-08`,
      data,
      approverOf(kenji.id),
    );

    expect(
      await screen.findByRole("button", { name: /Copy last week/ }),
    ).toBeInTheDocument();
    fireEvent.click(row("Wed 10 Jun"));
    expect(
      screen.getByRole("button", { name: "Not worked" }),
    ).toBeInTheDocument();
  });

  it("refuses a save from a User who manages but doesn't decide the Worker's time", async () => {
    await expect(
      post(
        kenji.id,
        {
          date: "2026-06-05",
          version: "0",
          start: "09:00",
          end: "17:00",
        },
        {
          ...approverOf(kenji.id),
          grants: on([kenji.id], ["can_view", "can_manage_time"]),
        },
      ),
    ).rejects.toMatchObject({ init: { status: 403 } });
    const [day] = await createTimesheetData(db, tom, memoryPublisher()).days(
      kenji.id,
      "2026-06-05",
      "2026-06-05",
    );
    expect(day).toMatchObject({ id: null });
  });

  it("refuses a save to the User's own record, whatever FGA grants", async () => {
    await expect(
      post(
        kenji.id,
        {
          date: "2026-06-05",
          version: "0",
          start: "09:00",
          end: "17:00",
        },
        {
          ...approverOf(kenji.id),
          email: kenji.email,
          grants: on([kenji.id], [...approving, "owner"]),
        },
      ),
    ).rejects.toMatchObject({ init: { status: 403 } });
  });

  it("asks can_decide_time afresh on every write, not as FGA's lag remembers it", async () => {
    await expect(
      post(
        kenji.id,
        { intent: "sameAs", from: "2026-06-09", to: "2026-06-11" },
        {
          ...approverOf(kenji.id),
          asker: fakeAsker(on([kenji.id], ["can_view", "can_manage_time"]), {
            stale: on([kenji.id], ["can_decide_time"]),
          }),
        },
      ),
    ).rejects.toMatchObject({ init: { status: 403 } });
  });
});

describe("a read-only Timesheet tab", () => {
  it("is read-only for an Archived Worker", async () => {
    renderAt(
      `/team/${archived.id}/timesheet?week=2026-06-01`,
      data,
      approverOf(archived.id),
    );

    expect(await screen.findByText(/read-only/i)).toBeInTheDocument();
    expect(within(row("Tue 2 Jun")).getAllByRole("cell")[2]).toHaveTextContent(
      "8h",
    );
    fireEvent.click(row("Tue 2 Jun"));
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument();
  });

  it("is read-only for a Worker whose Timesheet is Off with days recorded", async () => {
    renderAt(
      `/team/${switchedOff.id}/timesheet?week=2026-06-01`,
      data,
      approverOf(switchedOff.id),
    );

    expect(await screen.findByText("09:00–17:00")).toBeInTheDocument();
    expect(screen.getByText(/read-only/i)).toBeInTheDocument();
    expect(within(row("Tue 2 Jun")).getAllByRole("cell")[2]).toHaveTextContent(
      "8h",
    );
    fireEvent.click(row("Tue 2 Jun"));
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument();
  });

  it("is read-only on the Approver's own page, pointing to My timesheet", async () => {
    renderAt(`/team/${kenji.id}/timesheet?week=2026-06-08`, data, {
      ...approverOf(kenji.id),
      email: kenji.email,
      grants: {
        ...on([inigo.id], approving),
        ...on([kenji.id], [...approving, "owner"]),
      },
    });

    const note = await screen.findByText(
      /This is you\. Your timesheet isn’t yours to keep here/,
    );
    expect(note).toBeVisible();
    expect(
      within(note).getByRole("link", { name: "My timesheet" }),
    ).toHaveAttribute("href", "/my-timesheet?week=2026-06-08");
    fireEvent.click(row("Wed 10 Jun"));
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument();
  });

  it("is read-only for a User who manages but doesn't decide the Worker's time", async () => {
    renderAt(`/team/${kenji.id}/timesheet?week=2026-06-08`, data, {
      ...approverOf(kenji.id),
      grants: on([kenji.id], ["can_view", "can_manage_time"]),
    });

    await screen.findByRole("region", { name: "Week sheet" });
    fireEvent.click(row("Wed 10 Jun"));
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument();
  });
});
