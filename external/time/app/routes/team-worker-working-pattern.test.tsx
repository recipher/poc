import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { findToast } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { asWorkforceManager } from "../../db/decide-as-shown.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { createWorkingPatternsData } from "../data/working-patterns.server";
import { contextOf, renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";
import { reading } from "../test/said";
import { action } from "./team-worker-working-pattern";

// A Worker's Working pattern tab in Team: what an Approver sees and
// changes, the Worker's own page read-only, and an Archived Worker's.
// Each case takes its own Worker.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const tom = { id: "auth0|tom", name: "Tom Owner", email: "tom@example.com" };
const patterns = createWorkingPatternsData(db, tom, memoryPublisher());

const inCountry = (country: string) =>
  seededWorkers.find((worker) => worker.country === country)!;
const kenji = inCountry("JP");
const inigo = inCountry("ES");
const archived = inCountry("SN");
const valentina = inCountry("UY");

/** What an Account Owner or Workforce manager holds on their Account's Workers. */
const approving = [
  "can_view",
  "account_approver",
  "can_manage_time",
  "can_decide_time",
];
const on = (ids: readonly string[], relations: readonly string[]): Grants =>
  Object.fromEntries(ids.map((id) => [`worker:${id}`, relations]));

/** tom, an Approver of the Workers with `ids`, on Wednesday 16 December. */
const approverOf = (...ids: string[]) => ({
  email: tom.email,
  grants: on(ids, approving),
  workingPatterns: patterns,
  policies: createPoliciesData(db, tom, memoryPublisher()),
  timeOff: createTimeOffData(db, tom, memoryPublisher()),
  today: "2026-12-16",
});

const monToThu = [450, 450, 450, 450, 0, 0, 0];

beforeAll(async () => {
  for (const [workerId, from, minutes] of [
    [kenji.id, "2026-01-05", [480, 480, 480, 480, 480, 0, 0]],
    [kenji.id, "2026-09-07", [...monToThu, 0, 480, 480, 480, 480, 480, 0]],
    [kenji.id, "2027-01-04", monToThu],
    [archived.id, "2026-03-02", monToThu],
  ] as const) {
    const added = await patterns.addPattern(
      { workerId, from, weeks: minutes.length / 7, minutes: [...minutes] },
      "2026-12-16",
    );
    if (!added.ok) throw new Error(`Refused: ${added.failure}`);
  }
  await owner
    .updateTable("workerCopies")
    .set({ archived: true })
    .where("id", "=", archived.id)
    .execute();
});

/** Posts `fields` to the tab's action for `workerId`, as `options`' User. */
const post = (
  workerId: string,
  fields: [string, string][],
  options: Parameters<typeof contextOf>[1],
) =>
  action({
    request: new Request(`http://time.test/team/${workerId}/working-pattern`, {
      method: "POST",
      body: new URLSearchParams(fields),
    }),
    params: { workerId },
    context: contextOf(data, options),
  } as unknown as Parameters<typeof action>[0]);

describe("the Working pattern tab", () => {
  it("shows an Approver what's in force today, then each pattern newest first with its status, days and History", async () => {
    renderAt(`/team/${kenji.id}/working-pattern`, data, approverOf(kenji.id));

    const tabs = within(
      await screen.findByRole("navigation", { name: "Worker" }),
    );
    expect(tabs.getByRole("link", { name: "Working pattern" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      await screen.findByText(
        "Today: 2-week cycle · 35h a week on average, since 7 Sep 2026.",
      ),
    ).toBeVisible();
    const list = screen.getByRole("list", { name: "Working patterns" });
    const items = [...list.children] as HTMLElement[];
    expect(items.map((item) => item.getAttribute("aria-label"))).toEqual([
      "From 4 Jan 2027",
      "From 7 Sep 2026",
      "From 5 Jan 2026",
      null,
    ]);
    expect(within(items[0]!).getByText("Coming")).toBeVisible();
    expect(within(items[1]!).getByText("In force")).toBeVisible();
    expect(within(items[2]!).getByText("Past")).toBeVisible();
    expect(
      within(items[0]!).getByText("Mon–Thu, 7h 30m a day · 30h a week"),
    ).toBeVisible();
    expect(within(items[1]!).getByText(/to 3 Jan 2027/)).toBeVisible();
    // 16 December is 14 weeks on from 7 September: week 1 again.
    expect(
      within(items[1]!).getByRole("row", { current: true }),
    ).toHaveTextContent(/^Week 1/);
    // A Change is dated when it's written, by the database's clock.
    expect(
      within(items[2]!).getByText(
        reading(/^Added by Tom Owner, \d{1,2} \w+ \d{4}, \d\d:\d\d$/),
      ),
    ).toBeInTheDocument();
    expect(items[3]).toHaveTextContent(
      "Before 5 Jan 2026: their Country’s Working week, Mon–Fri, 8h a day · 40h a week.",
    );
    expect(
      screen.getByRole("button", { name: "Add a Working pattern" }),
    ).toBeVisible();
    expect(
      within(items[0]!).getByRole("button", {
        name: "Edit the Working pattern from 4 Jan 2027",
      }),
    ).toBeVisible();
  });

  it("says what's wrong with a pattern beside its field, and goes no further while anything is", async () => {
    renderAt(`/team/${inigo.id}/working-pattern`, data, approverOf(inigo.id));

    fireEvent.click(
      await screen.findByRole("button", { name: "Add a Working pattern" }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Week 1, Tue"), {
      target: { value: "25h" },
    });
    const next = dialog.getByRole("button", { name: "See what it does" });
    fireEvent.click(next);
    expect(
      await dialog.findByText(/Give each day a length such as 7h30/),
    ).toBeVisible();
    expect(dialog.getByText("Step 1 of 2")).toBeVisible();
    expect(dialog.getByLabelText("Week 1, Tue")).toHaveFocus();

    for (const day of ["Mon", "Tue", "Wed", "Thu", "Fri"]) {
      fireEvent.change(dialog.getByLabelText(`Week 1, ${day}`), {
        target: { value: "" },
      });
    }
    expect(
      await dialog.findByText(/At least one day needs a length/),
    ).toBeVisible();

    fireEvent.change(dialog.getByLabelText("Week 1, Tue"), {
      target: { value: "7:30" },
    });
    fireEvent.click(dialog.getByRole("radio", { name: "2 weeks" }));
    expect(dialog.getByLabelText("Week 2, Tue")).toHaveValue("7:30");
    await waitFor(() =>
      expect(dialog.queryByText(/At least one day needs a length/)).toBeNull(),
    );
    fireEvent.click(next);
    expect(await dialog.findByText("Step 2 of 2")).toBeVisible();
  });

  it("says which pattern runs on in a removed one's place, and that its History is kept", async () => {
    renderAt(`/team/${kenji.id}/working-pattern`, data, approverOf(kenji.id));

    const item = within(
      await screen.findByRole("listitem", { name: "From 7 Sep 2026" }),
    );
    fireEvent.click(item.getByRole("button", { name: /^Remove/ }));

    expect(
      await screen.findByText(
        "The one from 5 Jan 2026 runs on in its place: Mon–Fri, 8h a day · 40h a week. Its History is kept, and you can add it again.",
      ),
    ).toBeVisible();
  });

  it("adds, edits and removes a pattern for an Approver", async () => {
    const options = approverOf(valentina.id);
    const minutes = (lengths: number[]) =>
      lengths.map((length) => ["minutes", String(length)] as [string, string]);
    expect(
      await post(
        valentina.id,
        [
          ["intent", "add"],
          ["from", "2026-12-21"],
          ["weeks", "1"],
          ...minutes(monToThu),
        ],
        options,
      ),
    ).toEqual({ ok: true });
    const [added] = await patterns.patternsOf(valentina.id);

    expect(
      await post(
        valentina.id,
        [
          ["intent", "edit"],
          ["id", added!.id],
          ["from", "2020-01-01"],
          ["weeks", "1"],
          ...minutes(monToThu),
        ],
        options,
      ),
    ).toMatchObject({
      data: { ok: false, error: expect.stringMatching(/Start date/) },
      init: { status: 400 },
    });
    expect(
      await post(
        valentina.id,
        [
          ["intent", "remove"],
          ["id", added!.id],
        ],
        options,
      ),
    ).toEqual({ ok: true });
    expect(await patterns.patternsOf(valentina.id)).toEqual([]);
  });

  it("is read-only on the Worker's own page, which no change reaches", async () => {
    const own = {
      ...approverOf(kenji.id),
      email: kenji.email,
      grants: {
        ...on([inigo.id], approving),
        ...on([kenji.id], [...approving, "owner"]),
      },
    };
    renderAt(`/team/${kenji.id}/working-pattern`, data, own);

    expect(
      await screen.findByText(/This is you\. Your Working pattern isn’t yours/),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Add a Working pattern" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /^Edit/ })).toBeNull();
    await expect(
      post(
        kenji.id,
        [
          ["intent", "add"],
          ["from", "2027-02-01"],
          ["weeks", "1"],
          ...monToThu.map((m) => ["minutes", String(m)] as [string, string]),
        ],
        own,
      ),
    ).rejects.toMatchObject({ init: { status: 403 } });
  });

  it("says nobody may change an Archived Worker's", async () => {
    renderAt(
      `/team/${archived.id}/working-pattern`,
      data,
      approverOf(archived.id),
    );

    expect(
      await screen.findByText(
        `${archived.name} is Archived: nobody may change their Working pattern.`,
      ),
    ).toBeVisible();
    expect(
      screen.getByRole("listitem", { name: "From 2 Mar 2026" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Add a Working pattern" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });

  it("is Not found for a Worker whose time the User doesn't manage", async () => {
    renderAt(`/team/${inigo.id}/working-pattern`, data, approverOf(kenji.id));

    expect(await screen.findByText(/not found/i)).toBeVisible();
  });
});

describe("what a change to a Worker's pattern does", () => {
  const philippines = inCountry("PH");
  const nepal = inCountry("NP");
  let annualId: string;

  beforeAll(async () => {
    const policies = createPoliciesData(db, tom, memoryPublisher());
    const { id: defaultPolicy } = await policies.defaultPolicy();
    const annual = await policies.addType({
      name: "Annual leave",
      family: "leave",
    });
    if (!annual.ok) throw new Error("Annual leave was refused");
    await policies.setPolicyType(
      defaultPolicy,
      annual.value.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 25,
          carryOver: {
            tiers: [{ cap: 5, expiryMonths: 3 }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      setUpDay,
    );
    annualId = annual.value.id;
  });

  /** Records Annual leave for the Worker on 16 December. */
  async function recorded(workerId: string, firstDay: string, lastDay: string) {
    const result = await createTimeOffData(
      db,
      tom,
      memoryPublisher(),
    ).addTimeOff(
      {
        workerId,
        typeId: annualId,
        firstDay,
        lastDay,
        startsAfternoon: false,
        endsMorning: false,
      },
      "2026-12-16",
      { recording: { roles: asWorkforceManager } },
    );
    if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  }

  it("shows an added pattern summarised and its effect at step 2, Back to change it, then saves it", async () => {
    // Monday 11 to Friday 15 January 2027.
    await recorded(philippines.id, "2027-01-11", "2027-01-15");
    renderAt(
      `/team/${philippines.id}/working-pattern`,
      data,
      approverOf(philippines.id),
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "Add a Working pattern" }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Step 1 of 2")).toBeVisible();
    fireEvent.change(dialog.getByLabelText("Week 1, Fri"), {
      target: { value: "" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "See what it does" }));

    expect(await dialog.findByText("Step 2 of 2")).toBeVisible();
    expect(
      await dialog.findByText(
        "From 21 Dec 2026: Mon–Thu, 8h a day · 32h a week",
      ),
    ).toBeVisible();
    expect(
      await dialog.findByText(/Recounts their Time off from/),
    ).toHaveTextContent("Recounts their Time off from 21 Dec 2026.");
    const balance = dialog.getByRole("row", {
      name: /Annual leave ?1 Jan 2027 – 31 Dec 2027/,
    });
    // 25 pro-rated to 4 days of 5 for all of 2027.
    expect(balance).toHaveTextContent("25 days → 20 days");
    expect(balance).toHaveTextContent("5 days → 4 days");
    expect(balance).toHaveTextContent("20 days → 16 days");
    const recounted = dialog.getByRole("list", { name: "Time off recounted" });
    expect(recounted).toHaveTextContent(
      "Annual leave, 11 Jan 2027 to 15 Jan 2027 (Approved)5 days → 4 days",
    );
    expect(dialog.queryByText(/goes below nothing/)).toBeNull();

    fireEvent.click(dialog.getByRole("button", { name: "Back" }));
    expect(dialog.getByLabelText("Week 1, Fri")).toHaveValue("");
    fireEvent.click(dialog.getByRole("button", { name: "See what it does" }));
    const save = dialog.getByRole("button", { name: "Save" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await findToast("status")).toHaveTextContent(
      `Added ${philippines.name}’s Working pattern from 21 Dec 2026`,
    );
    expect(await patterns.patternsOf(philippines.id)).toMatchObject([
      { from: "2026-12-21", minutes: [480, 480, 480, 480, 0, 0, 0] },
    ]);
  });

  it("shows what removing a pattern does before Remove, warning of a Balance below nothing", async () => {
    const added = await patterns.addPattern(
      { workerId: nepal.id, from: "2026-12-07", weeks: 1, minutes: monToThu },
      "2026-12-16",
    );
    if (!added.ok) throw new Error(`Refused: ${added.failure}`);
    // Six weeks from Monday 4 January 2027: 24 days, 36 by Nepal’s
    // Working week of Sunday to Friday.
    await recorded(nepal.id, "2027-01-04", "2027-02-14");
    renderAt(`/team/${nepal.id}/working-pattern`, data, approverOf(nepal.id));

    const item = within(
      await screen.findByRole("listitem", { name: "From 7 Dec 2026" }),
    );
    fireEvent.click(item.getByRole("button", { name: /^Remove/ }));
    const dialog = within(await screen.findByRole("dialog"));

    expect(
      await dialog.findByText(/Recounts their Time off from/),
    ).toHaveTextContent(
      "Recounts their Time off from 7 Dec 2026, days gone included.",
    );
    expect(
      dialog.getByRole("row", {
        name: /Annual leave ?1 Jan 2027 – 31 Dec 2027/,
      }),
      // 25 pro-rated to 4 of Nepal's 6 days, 17, less 24; then 25 less 36.
    ).toHaveTextContent("−7 days → −11 days");
    expect(dialog.getByText(/A Balance goes below nothing/)).toBeVisible();

    const remove = dialog.getByRole("button", { name: "Remove" });
    expect(remove).toBeEnabled();
    fireEvent.click(remove);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await findToast("status")).toHaveTextContent(
      `Removed ${nepal.name}’s Working pattern from 7 Dec 2026`,
    );
    expect(await patterns.patternsOf(nepal.id)).toEqual([]);
  });

  it("says an hours Type's figures in hours and minutes", async () => {
    const vietnam = inCountry("VN");
    const policies = createPoliciesData(db, tom, memoryPublisher());
    const hourly = await policies.addType({
      name: "Hourly leave",
      family: "leave",
    });
    if (!hourly.ok) throw new Error("Hourly leave was refused");
    const country = await policies.addPolicy({
      country: "VN",
      region: null,
      accountId: null,
    });
    if (!country.ok) throw new Error("Vietnam was refused");
    await policies.setPolicyType(
      country.value.id,
      hourly.value.id,
      {
        approval: false,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "hours",
          allowance: 150 * 60 + 15,
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      setUpDay,
    );
    // Monday 11 to Friday 15 January 2027, 8h a day: 40h.
    const result = await createTimeOffData(
      db,
      tom,
      memoryPublisher(),
    ).addTimeOff(
      {
        workerId: vietnam.id,
        typeId: hourly.value.id,
        firstDay: "2027-01-11",
        lastDay: "2027-01-15",
        startsAfternoon: false,
        endsMorning: false,
      },
      "2026-12-16",
    );
    if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
    renderAt(
      `/team/${vietnam.id}/working-pattern`,
      data,
      approverOf(vietnam.id),
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "Add a Working pattern" }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    // Monday to Thursday, 7h 30m a day: 30h of the week.
    for (const day of ["Mon", "Tue", "Wed", "Thu"]) {
      fireEvent.change(dialog.getByLabelText(`Week 1, ${day}`), {
        target: { value: "7:30" },
      });
    }
    fireEvent.change(dialog.getByLabelText("Week 1, Fri"), {
      target: { value: "" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "See what it does" }));

    const balance = await dialog.findByRole("row", {
      name: /Hourly leave ?1 Jan 2027 – 31 Dec 2027/,
    });
    // Pro-rated to 30h of 40h: 112h 41m 15s, up to the minute.
    expect(balance).toHaveTextContent("150h 15m → 112h 42m");
    expect(balance).toHaveTextContent("40h → 30h");
    expect(balance).toHaveTextContent("110h 15m → 82h 42m");
    expect(
      dialog.getByRole("list", { name: "Time off recounted" }),
    ).toHaveTextContent(
      "Hourly leave, 11 Jan 2027 to 15 Jan 2027 (Recorded)40h → 30h",
    );
  });

  it("previews by the action as saving would refuse, saving nothing", async () => {
    const options = approverOf(valentina.id);
    expect(
      await post(
        valentina.id,
        [
          ["intent", "preview-add"],
          ["from", "2020-01-01"],
          ["weeks", "1"],
          ...monToThu.map((m) => ["minutes", String(m)] as [string, string]),
        ],
        options,
      ),
    ).toMatchObject({
      data: { ok: false, error: expect.stringMatching(/Start date/) },
      init: { status: 400 },
    });
  });
});
