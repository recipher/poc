import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { fireEvent, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { createWorkingPatternsData } from "../data/working-patterns.server";
import { contextOf, renderAt } from "../test/render";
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
        "Today: 2-week cycle · 35h a week on average, since 7 Sept 2026.",
      ),
    ).toBeVisible();
    const list = screen.getByRole("list", { name: "Working patterns" });
    const items = [...list.children] as HTMLElement[];
    expect(items.map((item) => item.getAttribute("aria-label"))).toEqual([
      "From 4 Jan 2027",
      "From 7 Sept 2026",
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
    expect(
      within(items[2]!).getByText(/Added by Tom Owner, 16 Dec 2026/),
    ).toBeInTheDocument();
    expect(items[3]).toHaveTextContent(
      "Before 5 Jan 2026: their Country’s Working week, Mon–Fri, 8h a day · 40h a week.",
    );
    expect(
      screen.getByRole("button", { name: "Add a Working pattern" }),
    ).toBeVisible();
    expect(
      within(items[0]!).getByRole("button", { name: "Edit" }),
    ).toBeVisible();
  });

  it("lists what's wrong with a pattern as it's typed, and saves none while anything is", async () => {
    renderAt(`/team/${inigo.id}/working-pattern`, data, approverOf(inigo.id));

    fireEvent.click(
      await screen.findByRole("button", { name: "Add a Working pattern" }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Week 1, Mon"), {
      target: { value: "25h" },
    });
    expect(
      dialog.getByText(/Give each day a length such as 7h30/),
    ).toBeVisible();
    expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();

    for (const day of ["Mon", "Tue", "Wed", "Thu", "Fri"]) {
      fireEvent.change(dialog.getByLabelText(`Week 1, ${day}`), {
        target: { value: "" },
      });
    }
    expect(dialog.getByText(/At least one day needs a length/)).toBeVisible();

    fireEvent.change(dialog.getByLabelText("Week 1, Tue"), {
      target: { value: "7:30" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "2 weeks" }));
    expect(dialog.getByLabelText("Week 2, Tue")).toHaveValue("7:30");
    expect(dialog.queryByRole("list", { name: "Problems" })).toBeNull();
    expect(dialog.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("says which pattern runs on in a removed one's place, and that its History is kept", async () => {
    renderAt(`/team/${kenji.id}/working-pattern`, data, approverOf(kenji.id));

    const item = within(
      await screen.findByRole("listitem", { name: "From 7 Sept 2026" }),
    );
    fireEvent.click(item.getByRole("button", { name: "Remove" }));

    expect(
      await screen.findByText(
        "The one from 5 Jan 2026 runs on in its place: Mon–Fri, 8h a day · 40h a week. Its History is kept.",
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
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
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
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  });

  it("is Not found for a Worker whose time the User doesn't manage", async () => {
    renderAt(`/team/${inigo.id}/working-pattern`, data, approverOf(kenji.id));

    expect(await screen.findByText(/not found/i)).toBeVisible();
  });
});
