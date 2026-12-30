import { newId } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import { createTimeOffData } from "../data/time-off.server";
import { noCarryOver, type TypeSettings } from "../lib/policies";
import { dialog, grid, policyPages } from "../test/policy-page";
import { renderAt } from "../test/render";
import { pickDate } from "@poc/ui/testing";
import { press } from "../test/press";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";

// A Type counted per Leave year in calendar days (ADR 0119), wherever it's
// set, asked for and read.

const calendarDays = (allowance: number): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    unit: "calendarDays",
    allowance,
    carryOver: noCarryOver,
  },
});

const { db, data, alice, policies, entitlements, open, offered } =
  await policyPages();

describe("in a Policy", async () => {
  const { id: policyId } = await policies.defaultPolicy();
  const opened = async (name: string) => {
    open("/policies/default");
    const table = await grid("Default");
    fireEvent.click(
      await table.findByRole("button", { name: new RegExp(`^${name}: `) }),
    );
    return dialog();
  };
  const saved = async () => {
    await press(screen, "Save");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  };

  it("is chosen per Leave year, earned monthly and carried over, and its cell and rows say only what it has", async () => {
    const { id } = await offered("Congés");
    const form = await opened("Congés");

    fireEvent.click(form.getByRole("radio", { name: /^Calendar days/ }));

    // Days off count too, so a Working pattern pro-rates nothing.
    expect(form.queryByRole("checkbox", { name: /^Pro-rate/ })).toBeNull();
    expect(
      form.getByText(/^Whole calendar days a Leave year; 0 for none/),
    ).toBeVisible();
    fireEvent.change(form.getByLabelText("Allowance"), {
      target: { value: "30" },
    });
    await chooseOption(form, "Accrual", "Monthly");
    fireEvent.click(form.getByRole("checkbox", { name: /carry over/ }));
    fireEvent.change(form.getByLabelText("Most days carried over"), {
      target: { value: "10" },
    });
    await saved();

    expect((await policies.defaultPolicy()).entries[id]).toMatchObject({
      counting: {
        per: "leaveYear",
        unit: "calendarDays",
        allowance: 30,
        accrual: "monthly",
        carryOver: { tiers: [{ cap: 10 }] },
      },
    });
    const table = await grid("Default");
    const cell = await table.findByRole("button", { name: /^Congés: / });
    expect(cell).toHaveTextContent("30 calendar days");
    expect(cell).toHaveTextContent("10 calendar days");
    expect(cell).not.toHaveTextContent(/ro-rated/);
    for (const row of ["Steps", "Protected days"]) {
      expect(
        table.getByRole("button", { name: new RegExp(`^Congés’s ${row}`) }),
      ).toBeVisible();
    }
    expect(
      table.getByRole("button", { name: "Congés’s Scheduling rules: None" }),
    ).toBeVisible();
    cleanup();
  });

  it("says how many Workers a switch affects, and whose Balance would fall below nothing, before it's saved", async () => {
    const { id } = await offered("Congés convertis");
    const on = "2026-06-15";
    const worker = seededWorkers.find(({ name }) => name === "Oliver Bennett")!;
    // Friday 7 to Monday 10 August 2026: 2 Working days, 4 calendar days.
    const booked = await createTimeOffData(
      db,
      alice,
      memoryPublisher(),
    ).addTimeOff(
      {
        workerId: worker.id,
        typeId: id,
        firstDay: "2026-08-07",
        lastDay: "2026-08-10",
        startsAfternoon: false,
        endsMorning: false,
      },
      on,
    );
    expect(booked.ok).toBe(true);
    const form = await opened("Congés convertis");
    expect(form.queryByRole("note")).toBeNull();

    fireEvent.click(form.getByRole("radio", { name: /^Calendar days/ }));
    const allow = (value: string) =>
      fireEvent.change(form.getByLabelText("Allowance"), { target: { value } });
    allow("3");

    // It asks once the fields have settled.
    const waiting = { timeout: 5000 };
    expect(
      await form.findByRole("note", { name: "If you save" }, waiting),
    ).toHaveTextContent(
      /This affects 1 Worker: .*convert\.\s?The Balance of Oliver Bennett would fall below nothing\./,
    );
    allow("30");
    expect(
      await form.findByText(
        "Nobody’s Balance would fall below nothing.",
        {},
        waiting,
      ),
    ).toBeVisible();
    cleanup();
  });

  it("says once what saving, handing the Type back and withdrawing it would each do alike", async () => {
    const name = "Congés rendus";
    const { id: typeId } = await offered(name);
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      typeId,
      {
        ...calendarDays(30),
        counting: { ...calendarDays(30).counting, unit: "days" },
      } as TypeSettings,
      setUpDay,
    );
    const austria = await policies.addPolicy({
      country: "AT",
      region: null,
      accountId: null,
    });
    if (!austria.ok) throw new Error("Austria was refused");
    await policies.setPolicyType(
      austria.value.id,
      typeId,
      calendarDays(30),
      setUpDay,
    );
    const worker = seededWorkers.find(({ country }) => country === "AT")!;
    const booked = await createTimeOffData(
      db,
      alice,
      memoryPublisher(),
    ).addTimeOff(
      {
        workerId: worker.id,
        typeId,
        firstDay: "2026-08-07",
        lastDay: "2026-08-10",
        startsAfternoon: false,
        endsMorning: false,
      },
      "2026-06-15",
    );
    expect(booked.ok).toBe(true);
    open("/policies/AT");
    fireEvent.click(
      await (
        await grid("Austria")
      ).findByRole("button", { name: new RegExp(`^${name}: `) }),
    );
    const form = await dialog();

    fireEvent.click(form.getByRole("radio", { name: /^Days / }));

    expect(
      await form.findByRole(
        "note",
        {
          name: "If you save, or choose “Use Default” or “Withdraw in Austria”",
        },
        { timeout: 5000 },
      ),
    ).toHaveTextContent(/This affects 1 Worker/);
    expect(form.getAllByText(/^This affects/)).toHaveLength(1);
    cleanup();
  });

  it("warns that Floating Holidays named to join it add nothing", async () => {
    const { id } = await offered("Congés flottants");
    await policies.setPolicyType(policyId, id, calendarDays(30), setUpDay);
    expect(
      await policies.setHolidays(
        policyId,
        { kind: "floating", typeId: id },
        "2026-06-15",
      ),
    ).toMatchObject({ ok: true });

    open("/policies/default");

    expect(
      await screen.findByText(
        "Holidays float into Congés flottants, which counts in calendar days here, so they add nothing.",
      ),
    ).toBeVisible();
    await policies.setHolidays(policyId, { kind: "fixed" }, "2026-06-15");
    cleanup();
  });

  it("says which days count, the rest day Sunday unless another is chosen, in its cell and its Changes", async () => {
    const { id } = await offered("Vacaciones");
    const form = await opened("Vacaciones");
    expect(form.queryByRole("group", { name: "Which days count" })).toBeNull();

    fireEvent.click(form.getByRole("radio", { name: /^Calendar days/ }));
    const days = within(form.getByRole("group", { name: "Which days count" }));
    expect(
      days.getByRole("radio", { name: /^Every day\s?Weekends/ }),
    ).toBeChecked();
    expect(days.queryByLabelText("Weekly rest day")).toBeNull();
    fireEvent.click(days.getByRole("radio", { name: /weekly rest day/ }));
    expect(days.getByLabelText("Weekly rest day")).toHaveTextContent("Sunday");
    fireEvent.change(form.getByLabelText("Allowance"), {
      target: { value: "20" },
    });
    await saved();

    expect((await policies.defaultPolicy()).entries[id]).toMatchObject({
      counting: { dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 } },
    });
    const table = await grid("Default");
    const cell = await table.findByRole("button", { name: /^Vacaciones: / });
    expect(cell).toHaveTextContent(
      "Counting every day except Holidays and Sundays",
    );
    expect(cell).toHaveAccessibleName(
      /counting every day except Holidays and Sundays/,
    );
    cleanup();

    open("/policies/default?view=changes");
    expect(
      (
        await screen.findAllByText(
          /20 calendar days a year.*counting every day except Holidays and Sundays/,
        )
      )[0],
    ).toBeVisible();
    cleanup();

    const again = await opened("Vacaciones");
    expect(again.getByRole("radio", { name: /weekly rest day/ })).toBeChecked();
    fireEvent.click(
      again.getByRole("radio", { name: /^Every day\s?Weekends/ }),
    );
    await saved();
    expect((await policies.defaultPolicy()).entries[id]).not.toHaveProperty(
      "counting.dayCount",
    );
    cleanup();
  });

  it("stays in calendar days per Rolling period, whole and never pro-rated, with its Day count, as its cell says", async () => {
    const { id } = await offered("Congés roulants");
    await policies.setPolicyType(policyId, id, calendarDays(30), setUpDay);
    const form = await opened("Congés roulants");

    fireEvent.click(form.getByRole("radio", { name: /^Per Rolling period/ }));

    expect(form.getByRole("radio", { name: /^Calendar days/ })).toBeChecked();
    expect(form.queryByRole("checkbox", { name: /^Pro-rate/ })).toBeNull();
    expect(
      form.getByText("Given whole, whatever a Worker’s Working pattern."),
    ).toBeVisible();
    fireEvent.click(
      form.getByRole("radio", { name: /^Every day except Holidays and/ }),
    );
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "120" },
    });
    await saved();

    const cell = await (
      await grid("Default")
    ).findByRole("button", { name: /^Congés roulants: / });
    expect(cell).toHaveTextContent("120 calendar days in any 12 months");
    expect(cell).toHaveTextContent(
      "Counting every day except Holidays and Sundays",
    );
    expect(cell).not.toHaveTextContent(/pro-rated/i);
    cleanup();
  });

  it("is chosen for a Type that doesn't count, with its Day count, as its cell says", async () => {
    await offered("Congés non comptés");
    const form = await opened("Congés non comptés");

    fireEvent.click(form.getByRole("radio", { name: /^Doesn’t count/ }));
    fireEvent.click(form.getByRole("radio", { name: /^Calendar days/ }));
    fireEvent.click(
      form.getByRole("radio", { name: /^Every day except Holidays(?! and)/ }),
    );
    await saved();

    const cell = await (
      await grid("Default")
    ).findByRole("button", { name: /^Congés non comptés: / });
    expect(cell).toHaveTextContent("Doesn’t count, in calendar days");
    expect(cell).toHaveTextContent("Counting every day except Holidays");
    cleanup();
  });

  it("is chosen per Arrival, whole, with its Day count, as its cell and its Changes say", async () => {
    const { id } = await offered("Licença-paternidade");
    let form = await opened("Licença-paternidade");

    fireEvent.click(form.getByRole("radio", { name: /^Per Arrival/ }));
    expect(form.queryByRole("group", { name: "Which days count" })).toBeNull();
    fireEvent.click(form.getByRole("radio", { name: /^Calendar days/ }));
    expect(form.getByText("Whole calendar days; 0 for none")).toBeVisible();
    fireEvent.click(
      form.getByRole("radio", { name: /^Every day except Holidays(?! and)/ }),
    );
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "10" },
    });
    await saved();

    expect((await policies.defaultPolicy()).entries[id]).toMatchObject({
      counting: {
        per: "arrival",
        unit: "calendarDays",
        allowance: 10,
        dayCount: { days: "exceptHolidays" },
      },
    });
    const cell = await (
      await grid("Default")
    ).findByRole("button", { name: /^Licença-paternidade: / });
    expect(cell).toHaveTextContent("10 calendar days an Arrival");
    expect(cell).toHaveTextContent("Counting every day except Holidays");
    cleanup();

    open("/policies/default?view=changes");
    expect(
      (
        await screen.findAllByText(
          /10 calendar days an Arrival.*counting every day except Holidays/,
        )
      )[0],
    ).toBeVisible();
    cleanup();

    form = await opened("Licença-paternidade");
    expect(
      form.getByRole("radio", { name: /^Every day except Holidays(?! and)/ }),
    ).toBeChecked();
    cleanup();
  });

  it("is chosen per Occasion with its Day count, which its cell says beside that it's not pro-rated", async () => {
    await offered("Licença-casamento");
    const form = await opened("Licença-casamento");

    fireEvent.click(form.getByRole("radio", { name: /^Per Occasion/ }));
    fireEvent.click(form.getByRole("radio", { name: /^Calendar days/ }));
    fireEvent.click(
      form.getByRole("radio", { name: /^Every day except Holidays and/ }),
    );
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "3" },
    });
    await saved();

    const cell = await (
      await grid("Default")
    ).findByRole("button", { name: /^Licença-casamento: / });
    expect(cell).toHaveTextContent("3 calendar days an Occasion");
    expect(cell).toHaveTextContent("Not pro-rated");
    expect(cell).toHaveTextContent(
      "Counting every day except Holidays and Sundays",
    );
    expect(cell).toHaveAccessibleName(
      /not pro-rated, counting every day except Holidays and Sundays/,
    );
    cleanup();
  });

  it("says the Steps it drops, and keeps its Scheduling rules", async () => {
    const { id } = await offered("Congés échelonnés");
    await policies.setPolicyType(
      policyId,
      id,
      {
        ...calendarDays(20),
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 20,
          carryOver: noCarryOver,
          steps: {
            countFrom: "reachedIn",
            list: [{ months: 12, allowance: 25 }],
          },
          schedulingRules: [
            { kind: "mostInOneBlock", length: { amount: 10, unit: "days" } },
          ],
        },
      },
      setUpDay,
    );
    const form = await opened("Congés échelonnés");

    fireEvent.click(form.getByRole("radio", { name: /^Calendar days/ }));

    expect(
      form.getByText(
        "Counted in calendar days now, Congés échelonnés drops its Steps here: set them again in their own row.",
      ),
    ).toBeVisible();
    fireEvent.change(form.getByLabelText("Allowance"), {
      target: { value: "28" },
    });
    await saved();
    expect((await policies.defaultPolicy()).entries[id]).toMatchObject({
      counting: {
        unit: "calendarDays",
        schedulingRules: [
          { kind: "mostInOneBlock", length: { amount: 10, unit: "days" } },
        ],
      },
    });
    expect(
      (await grid("Default")).getByRole("button", {
        name: "Congés échelonnés’s Scheduling rules: At most 10 calendar days in one Block",
      }),
    ).toBeVisible();
    cleanup();
  });
});

describe("for a Worker", () => {
  const timeOff = createTimeOffData(db, alice, memoryPublisher());
  const oliver = seededWorkers.find(({ name }) => name === "Oliver Bennett")!;
  const today = "2026-06-15";

  beforeAll(async () => {
    const added = await policies.addType({
      name: "Congés payés",
      family: "leave",
    });
    if (!added.ok) throw new Error("Congés was refused");
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      added.value.id,
      calendarDays(12),
      setUpDay,
    );
  });

  it("says how many days the leave costs, weekend and Holiday included, and its Balance in calendar days", async () => {
    renderAt("/my-time-off/2026", data, {
      email: oliver.email,
      grants: { [`worker:${oliver.id}`]: ["can_view", "owner"] } as Grants,
      policies,
      timeOff,
      today,
    });
    const card = within(
      await screen
        .findByRole("region", { name: "Balances" })
        .then((balances) =>
          within(balances).getByText("Congés payés").closest("li")!,
        ),
    );
    expect(card.getByText("in calendar days")).toBeVisible();
    expect(card.getByText("12 calendar days left")).toBeVisible();

    // Friday 28 to Monday 31 August 2026, the Summer Bank Holiday.
    await screen.findByRole("region", { name: "August 2026" });
    fireEvent.click(screen.getByLabelText(/^Friday 28 August 2026:/));
    fireEvent.click(screen.getByLabelText(/^Monday 31 August 2026:/));
    const form = within(
      within(
        await screen.findByRole("dialog", { name: "Request time off" }),
      ).getByRole("form", { name: "Time off" }),
    );
    expect(form.getAllByText(/\b4 calendar days\b/)[0]).toBeVisible();
    expect(form.queryByLabelText(/afternoon|midday/i)).toBeNull();
    cleanup();
  });

  it("says which days inside the leave don't count", async () => {
    const added = await policies.addType({
      name: "Licencia",
      family: "leave",
    });
    if (!added.ok) throw new Error("Licencia was refused");
    const settings = calendarDays(20);
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      added.value.id,
      {
        ...settings,
        counting: {
          ...settings.counting,
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
        } as TypeSettings["counting"],
      },
      setUpDay,
    );
    renderAt("/my-time-off/2026", data, {
      email: oliver.email,
      grants: { [`worker:${oliver.id}`]: ["can_view", "owner"] } as Grants,
      policies,
      timeOff,
      today,
    });

    // Friday 28 to Monday 31 August 2026, the Summer Bank Holiday.
    await screen.findByRole("region", { name: "August 2026" });
    fireEvent.click(screen.getByLabelText(/^Friday 28 August 2026:/));
    fireEvent.click(screen.getByLabelText(/^Monday 31 August 2026:/));
    const form = within(
      within(
        await screen.findByRole("dialog", { name: "Request time off" }),
      ).getByRole("form", { name: "Time off" }),
    );
    fireEvent.keyDown(form.getByLabelText("Type"), { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: /^Licencia/ }));

    const counts = within(form.getByRole("region", { name: "What it counts" }));
    expect(counts.getByText(/^Counts/)).toHaveTextContent(
      "Counts 2 calendar days, every day except Holidays and Sundays",
    );
    expect(counts.getByText(/^Not counted:/)).toHaveTextContent(
      /^Not counted: 1 Sunday, .*Bank Holiday \(Holiday\)$/,
    );
    cleanup();
  });

  it("says once it's asked for which days don't count, colours only those that do, and never calls it full-time", async () => {
    const { id: typeId } = await offered("Licencia pedida");
    const settings = calendarDays(20);
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      typeId,
      {
        ...settings,
        approval: true,
        counting: {
          ...settings.counting,
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          schedulingRules: [
            {
              kind: "requirement",
              id: newId(),
              length: { amount: 10, unit: "days" },
            },
          ],
        } as TypeSettings["counting"],
      },
      setUpDay,
    );
    // Friday 22 to Tuesday 26 May 2026.
    const asked = await timeOff.addTimeOff(
      {
        workerId: oliver.id,
        typeId,
        firstDay: "2026-05-22",
        lastDay: "2026-05-26",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    if (!asked.ok) throw new Error("It was refused");
    const notCounted = /^Not counted: Sun 24 May, Mon 25 May \(.*\)\.$/;
    const options = {
      policies,
      timeOff,
      today,
      email: oliver.email,
      grants: { [`worker:${oliver.id}`]: ["can_view", "owner"] } as Grants,
    };
    renderAt("/my-time-off/2026", data, options);

    const balances = await screen.findByRole("region", { name: "Balances" });
    const card = within(
      within(balances).getByText("Licencia pedida").closest("li")!,
    );
    expect(card.getByText("20 calendar days a year")).toBeVisible();
    expect(
      card.getByText(/^10 calendar days in one go: not yet booked/),
    ).toBeVisible();
    const filled = (day: RegExp) =>
      screen.getByLabelText(day).querySelector('[data-part="day"]') !== null;
    expect(filled(/^Friday 22 May 2026:/)).toBe(true);
    expect(filled(/^Saturday 23 May 2026:/)).toBe(true);
    expect(filled(/^Sunday 24 May 2026:/)).toBe(false);
    expect(filled(/^Monday 25 May 2026:/)).toBe(false);

    fireEvent.click(screen.getByLabelText(/^Friday 22 May 2026:/));
    const opened = within(
      await screen.findByRole("region", { name: "Opened time off" }),
    );
    expect(opened.getByText(/3 calendar days/)).toBeVisible();
    expect(opened.getByText(notCounted)).toBeVisible();

    // To the Friday after: Saturday would cost a day more, and Sunday none.
    fireEvent.click(opened.getByRole("button", { name: "Change dates" }));
    const change = within(opened.getByRole("form", { name: "Change dates" }));
    await pickDate(change.getByLabelText("Last day"), "2026-05-29");
    expect(change.getByText(/^Counts/)).toHaveTextContent(
      "Counts 6 calendar days",
    );
    expect(change.getByText(/^Not counted: 1 Sunday, /)).toBeVisible();
    expect(
      change.getByText(
        "Stops short of days you don’t work: Sat 30 May just after it.",
      ),
    ).toBeVisible();
    cleanup();

    renderAt(`/team/${oliver.id}/2026`, data, {
      ...options,
      email: alice.email,
      grants: {
        [`worker:${oliver.id}`]: [
          "can_view",
          "account_approver",
          "can_manage_time",
          "can_decide_time",
        ],
      } as Grants,
    });
    const request = within(
      await screen.findByRole("article", { name: /^Licencia pedida/ }),
    );
    expect(request.getByText(notCounted)).toBeVisible();
    cleanup();
  });

  it("names the Unit in words in the form's Type picker", async () => {
    renderAt("/my-time-off/2026", data, {
      email: oliver.email,
      grants: { [`worker:${oliver.id}`]: ["can_view", "owner"] } as Grants,
      policies,
      timeOff,
      today,
    });
    await screen.findByRole("region", { name: "August 2026" });
    fireEvent.click(screen.getByLabelText(/^Monday 3 August 2026:/));
    fireEvent.click(screen.getByLabelText(/^Tuesday 4 August 2026:/));
    const form = within(
      within(
        await screen.findByRole("dialog", { name: "Request time off" }),
      ).getByRole("form", { name: "Time off" }),
    );
    fireEvent.keyDown(form.getByLabelText("Type"), { key: "Enter" });

    expect(
      await screen.findByRole("option", {
        name: "Congés payés (in calendar days)",
      }),
    ).toBeVisible();
    cleanup();
  });

  it.each([
    [
      "an Arrival",
      {
        per: "arrival",
        unit: "calendarDays",
        dayCount: { days: "exceptHolidays" },
        allowance: 10,
        allowanceForSeveral: null,
        window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
        mostBlocks: null,
      },
    ],
    [
      "an Occasion",
      {
        per: "occasion",
        unit: "calendarDays",
        dayCount: { days: "exceptHolidays" },
        proRate: false,
        gives: { allowance: 10, deadline: null, mostBlocks: null },
      },
    ],
  ] as const satisfies [string, TypeSettings["counting"]][])(
    "says which days inside leave for %s don't count",
    async (what, counting) => {
      const { id: typeId } = await offered(`Leave for ${what}`);
      const { id } = await policies.defaultPolicy();
      await policies.setPolicyType(
        id,
        typeId,
        {
          approval: true,
          backdating: "unlimited",
          counting,
        },
        setUpDay,
      );
      renderAt("/my-time-off/2026", data, {
        email: oliver.email,
        grants: { [`worker:${oliver.id}`]: ["can_view", "owner"] } as Grants,
        policies,
        timeOff,
        today,
      });

      await screen.findByRole("region", { name: "August 2026" });
      fireEvent.click(screen.getByLabelText(/^Friday 28 August 2026:/));
      fireEvent.click(screen.getByLabelText(/^Monday 31 August 2026:/));
      const form = within(
        within(
          await screen.findByRole("dialog", { name: "Request time off" }),
        ).getByRole("form", { name: "Time off" }),
      );
      fireEvent.keyDown(form.getByLabelText("Type"), { key: "Enter" });
      fireEvent.click(
        await screen.findByRole("option", {
          name: new RegExp(`^Leave for ${what}`),
        }),
      );

      const counts = within(
        form.getByRole("region", { name: "What it counts" }),
      );
      expect(counts.getByText(/^Counts/)).toHaveTextContent(
        "Counts 3 calendar days, every day except Holidays",
      );
      expect(counts.getByText(/^Not counted:/)).toHaveTextContent(
        /^Not counted: .*Bank Holiday \(Holiday\)$/,
      );
      cleanup();
    },
  );

  it("shows in Entitlements in calendar days, adjusted by a whole number of them", async () => {
    renderAt(`/entitlements?q=Oliver`, data, {
      email: alice.email,
      policies,
      entitlements,
      today,
    });
    const table = within(
      await screen.findByRole("table", { name: "Entitlements" }),
    );
    fireEvent.click(
      table.getByRole("button", {
        name: "Adjust Oliver Bennett’s Congés payés",
      }),
    );
    const form = await dialog();
    const adjust = async (days: string) => {
      fireEvent.change(form.getByLabelText("Calendar days"), {
        target: { value: days },
      });
      fireEvent.click(form.getByRole("button", { name: "Adjust" }));
    };
    fireEvent.change(form.getByLabelText("Reason"), {
      target: { value: "Agreed" },
    });
    await adjust("1.5");
    expect(
      await form.findByText(
        "Whole calendar days, added or taken away, never 0",
      ),
    ).toBeVisible();
    await adjust("2");

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(
      await screen.findByRole("button", {
        name: "Adjust Oliver Bennett’s Congés payés",
      }),
    ).toHaveTextContent("14 calendar days");
    expect(await screen.findByText(/^\+2 calendar days$/)).toBeVisible();
    cleanup();
  });
});
