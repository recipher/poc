import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Country } from "@poc/ui/lib/countries";

import type { DB } from "../../db/types.ts";
import { applyCountryYears } from "../data/holiday-country-years.server";
import { createEntitiesData } from "../data/legal-entities.server";
import { renderAt } from "../test/render";
import {
  addOperationsTeamIn,
  addSchedulablePayGroup,
  fundingByOperationsTeam,
  holdCountryYears,
} from "../test/schedules";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

// The tests generate and approve Schedules, so they get their own
// database, each in a Country of its own with a small invented calendar.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

/** Today: Friday 11 December 2026, in Dec 2026. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

/** The Schedules grid. */
async function grid() {
  const pane = await screen.findByRole("region", {
    name: "Selected pay group",
  });
  return within(await within(pane).findByRole("table", { name: "Schedules" }));
}

/** The grid's row for the period labelled `label`. */
async function row(label: string) {
  const cell = (await grid()).getByText(label, {
    selector: "[data-pay-period] *, [data-pay-period]",
  });
  return cell.closest("tr")!;
}

/** The chip of `milestone` in `row`'s chain. */
async function cellOf(tr: HTMLElement, milestone: string) {
  return tr.querySelector<HTMLElement>(`[data-milestone="${milestone}"]`)!;
}

/** Turns on the timeline's Periods without a schedule. */
async function showPeriodsWithoutASchedule() {
  fireEvent.click(
    await screen.findByRole("switch", { name: "Periods without a schedule" }),
  );
}

/**
 * The tooltip `trigger` shows once focused, with its colour, should it
 * have one; closed again after.
 */
async function tooltipOf(trigger: Element) {
  fireEvent.focus(trigger);
  const tooltip = await screen.findByRole("tooltip");
  const shown = {
    text: tooltip.textContent,
    colour: document
      .querySelector("[data-slot=tooltip-content]")
      ?.getAttribute("data-colour"),
  };
  await act(async () => {
    fireEvent.blur(trigger);
    fireEvent.keyDown(document.body, { key: "Escape" });
  });
  return shown;
}

/** The status tooltip of the period labelled `label`. */
async function statusOf(label: string) {
  const period = (await row(label)).querySelector("[data-pay-period]")!;
  return tooltipOf(period.querySelector("[data-slot=tooltip-trigger]")!);
}

/** The tooltip of `milestone`'s date in the period labelled `label`. */
async function dateTooltipOf(label: string, milestone: string) {
  const cell = await cellOf(await row(label), milestone);
  const trigger = cell.querySelector("[data-slot=tooltip-trigger]");
  if (!trigger) throw new Error(`${milestone} in ${label} has no tooltip`);
  return (await tooltipOf(trigger)).text;
}

/** Approves every Draft of the Pay group, through the data. */
async function approveAll(payGroupId: string) {
  const ids = (await data.listSchedules(payGroupId)).flatMap(({ draft }) =>
    draft ? [draft.id] : [],
  );
  const approved = await data.approveSchedules(payGroupId, ids);
  if (!approved.ok) throw new Error(approved.failure);
}

/** Generates the Pay group's Schedules for `from` to `to`. */
async function generate(payGroupId: string, from: string, to: string) {
  const generated = await data.generateSchedules(regularCycleOf(payGroupId), {
    from,
    to,
  });
  if (!generated.ok) throw new Error(generated.failure);
}

/** Moves the Payroll provider `id` to `country`. */
async function movePayrollProvider(id: string, country: Country) {
  await owner
    .updateTable("payrollProviders")
    .set({ country })
    .where("id", "=", id)
    .execute();
}

describe("a Pay period's status tooltip", () => {
  it("gives each period's status in words, coloured by it", async () => {
    // Dec and Jan go Live; then the Payroll provider moves to SK, whose
    // 29 Dec is a Holiday, and Dec is generated again, replacing version
    // 1, and Feb for the first time.
    const added = await addSchedulablePayGroup(owner, data, "HU");
    await holdCountryYears(owner, "HU", { 2026: {}, 2027: {} });
    await holdCountryYears(owner, "SK", {
      2026: { Midwinter: "2026-12-29" },
      2027: {},
    });
    await generate(added.payGroupId, "2026-12-01", "2027-01-01");
    await approveAll(added.payGroupId);
    await movePayrollProvider(added.payrollProviderId, "SK");
    await generate(added.payGroupId, "2026-12-01", "2026-12-01");
    await generate(added.payGroupId, "2027-02-01", "2027-02-01");

    renderAt(`/schedules/${added.payGroupId}`, data);
    await showPeriodsWithoutASchedule();

    expect(await statusOf("Dec 2026")).toEqual({
      text: "Draft · Replaces v1",
      colour: "amber",
    });
    expect(await statusOf("Jan 2027")).toEqual({
      text: "Live v1",
      colour: "green",
    });
    expect(await statusOf("Feb 2027")).toEqual({
      text: "Draft · New",
      colour: "amber",
    });
    expect(await statusOf("Mar 2027")).toEqual({
      text: "No schedule",
      colour: "plain",
    });
  });

  it("stripes each period as the calendars colour it: Live green, a Draft amber", async () => {
    const added = await addSchedulablePayGroup(owner, data, "MT");
    await holdCountryYears(owner, "MT", { 2026: {}, 2027: {} });
    await generate(added.payGroupId, "2026-12-01", "2026-12-01");
    await approveAll(added.payGroupId);
    await generate(added.payGroupId, "2027-01-01", "2027-01-01");

    renderAt(`/schedules/${added.payGroupId}`, data);
    await showPeriodsWithoutASchedule();

    const stripe = async (label: string) =>
      (await row(label)).querySelector("td")!;
    expect(await stripe("Dec 2026")).toHaveClass("bg-emerald-500");
    expect(await stripe("Jan 2027")).toHaveClass("bg-amber-500");
    expect(await stripe("Feb 2027")).not.toHaveClass(
      "bg-emerald-500",
      "bg-amber-500",
    );
  });

  it("names the version a period's Live Schedule is", async () => {
    const added = await addSchedulablePayGroup(owner, data, "RO");
    await holdCountryYears(owner, "RO", { 2026: {}, 2027: {} });
    await holdCountryYears(owner, "BG", {
      2026: { Midwinter: "2026-12-29" },
      2027: {},
    });
    await generate(added.payGroupId, "2026-12-01", "2026-12-01");
    await approveAll(added.payGroupId);
    await movePayrollProvider(added.payrollProviderId, "BG");
    await generate(added.payGroupId, "2026-12-01", "2026-12-01");
    await approveAll(added.payGroupId);

    renderAt(`/schedules/${added.payGroupId}`, data);

    expect(await statusOf("Dec 2026")).toEqual({
      text: "Live v2",
      colour: "green",
    });
  });

  it("is red, saying so, for an Out of date Draft", async () => {
    // Drafts for Dec and Jan; then 29 Jan becomes a Holiday, so Jan's
    // Draft no longer matches.
    const added = await addSchedulablePayGroup(owner, data, "HR");
    await holdCountryYears(owner, "HR", { 2026: {}, 2027: {} });
    await generate(added.payGroupId, "2026-12-01", "2027-01-01");
    await holdCountryYears(
      owner,
      "HR",
      { 2027: { Midwinter: "2027-01-29" } },
      2,
    );

    renderAt(`/schedules/${added.payGroupId}`, data);

    expect(await statusOf("Jan 2027")).toEqual({
      text: "Draft · New · Out of date",
      colour: "red",
    });
    expect(await statusOf("Dec 2026")).toEqual({
      text: "Draft · New",
      colour: "amber",
    });
  });
});

describe("a moved date", () => {
  /**
   * A Pay group in AT whose Legal Entity is in Vienna (AT-9), whose Dec
   * 2026 Pay date (Thu 31 Dec, the last day) is Vienna's Holiday, so moves
   * to Wed 30 Dec; its Funding, 2 days before (Mon 28 Dec), is a Holiday
   * of the whole of AT, where its Payroll provider is, so moves to Fri 25
   * Dec. Dec is Live should `approve` be set, a Draft otherwise.
   */
  async function movedInVienna({ approve }: { approve: boolean }) {
    const added = await addSchedulablePayGroup(owner, data, "AT");
    await owner
      .updateTable("legalEntities")
      .set({ region: "AT-9" })
      .where("id", "=", added.legalEntityId)
      .execute();
    await applyCountryYears(owner, [
      {
        country: "AT",
        year: 2026,
        version: 1,
        holidays: [
          { name: "Vienna Day", date: "2026-12-31", regions: ["AT-9"] },
          { name: "Tyrol Day", date: "2026-12-31", regions: ["AT-7"] },
          { name: "Boxing Monday", date: "2026-12-28", regions: [] },
        ],
      },
      { country: "AT", year: 2027, version: 1, holidays: [] },
    ]);
    await generate(added.payGroupId, "2026-12-01", "2026-12-01");
    if (approve) await approveAll(added.payGroupId);
    return added;
  }

  it("has a dot, and a tooltip saying where its gap alone put it, and why, with whose Holiday", async () => {
    const added = await movedInVienna({ approve: false });

    renderAt(`/schedules/${added.payGroupId}`, data);

    const december = await row("Dec 2026");
    const payDate = await cellOf(december, "Pay date");
    expect(payDate).toHaveTextContent("Wed 30 Dec");
    expect(payDate.querySelector("[data-moved]")).toBeInTheDocument();
    expect(await dateTooltipOf("Dec 2026", "Pay date")).toBe(
      "Moved from Thu 31 Dec (Vienna Day: Legal entity, AT-9)",
    );
    expect(await dateTooltipOf("Dec 2026", "Funding")).toBe(
      "Moved from Mon 28 Dec (Boxing Monday: Payroll provider, AT)",
    );
  });

  it("explains a Live Schedule's moves from the Copy as it is now", async () => {
    const added = await movedInVienna({ approve: true });

    renderAt(`/schedules/${added.payGroupId}`, data);

    expect(await dateTooltipOf("Dec 2026", "Pay date")).toBe(
      "Moved from Thu 31 Dec (Vienna Day: Legal entity, AT-9)",
    );
  });

  it("says only where a Live date moved from once the Copy no longer gives a reason", async () => {
    const added = await movedInVienna({ approve: true });
    await applyCountryYears(owner, [
      { country: "AT", year: 2026, version: 2, holidays: [] },
    ]);

    renderAt(`/schedules/${added.payGroupId}`, data);

    const payDate = await cellOf(await row("Dec 2026"), "Pay date");
    expect(payDate).toHaveTextContent("Wed 30 Dec");
    expect(payDate.querySelector("[data-moved]")).toBeInTheDocument();
    expect(await dateTooltipOf("Dec 2026", "Pay date")).toBe(
      "Moved from Thu 31 Dec",
    );
  });

  it("has no dot nor tooltip where a date didn't move", async () => {
    const added = await movedInVienna({ approve: false });
    // Mar 2027 ends on a Wednesday, with no Holiday in its way.
    await generate(added.payGroupId, "2027-03-01", "2027-03-01");

    renderAt(`/schedules/${added.payGroupId}`, data);

    const march = await cellOf(await row("Mar 2027"), "Pay date");
    expect(march).toHaveTextContent("Wed 31 Mar");
    expect(march.querySelector("[data-moved]")).not.toBeInTheDocument();
    expect(
      march.querySelector("[data-slot=tooltip-trigger]"),
    ).not.toBeInTheDocument();
  });
});

describe("a date moved off a Closure", () => {
  it("names the Closure and its Party, even once a Live Schedule's Closure is removed", async () => {
    // HR's Dec 2026 Pay date, Thu 31 Dec, is the Legal Entity's Closure.
    const added = await addSchedulablePayGroup(owner, data, "HR");
    await holdCountryYears(owner, "HR", { 2026: {}, 2027: {} });
    const legalEntity = {
      party: "legalEntity" as const,
      id: added.legalEntityId,
    };
    await data.addClosure(legalEntity, {
      date: "2026-12-31",
      name: "Year end",
    });
    await generate(added.payGroupId, "2026-12-01", "2026-12-01");
    await approveAll(added.payGroupId);
    await data.removeClosure(legalEntity, "2026-12-31");

    renderAt(`/schedules/${added.payGroupId}`, data);

    expect(await cellOf(await row("Dec 2026"), "Pay date")).toHaveTextContent(
      "Wed 30 Dec",
    );
    expect(await dateTooltipOf("Dec 2026", "Pay date")).toBe(
      "Moved from Thu 31 Dec (Closure, Year end: Legal entity)",
    );
  });
});

describe("a date moved for the Operations team", () => {
  /**
   * A Pay group in PL whose Legal Entity's team is in Geneva, keeping
   * Funding, whose Dec 2026 gap-alone day, Tue 29 Dec, is Geneva's
   * Holiday, so it moves to Mon 28 Dec. Dec is Live. The team's id.
   */
  async function movedInGeneva() {
    const team = await addOperationsTeamIn(data, "CH", "CH-GE");
    const added = await addSchedulablePayGroup(owner, data, "PL", {
      operationsTeamId: team,
    });
    await holdCountryYears(owner, "PL", { 2026: {}, 2027: {} });
    await applyCountryYears(owner, [
      {
        country: "CH",
        year: 2026,
        version: 1,
        holidays: [
          { name: "Geneva Day", date: "2026-12-29", regions: ["CH-GE"] },
        ],
      },
      { country: "CH", year: 2027, version: 1, holidays: [] },
    ]);
    await fundingByOperationsTeam(data, added.milestoneSetId);
    await generate(added.payGroupId, "2026-12-01", "2026-12-01");
    await approveAll(added.payGroupId);
    return { ...added, team };
  }

  it("names the team by its name now, renamed since the Schedule was made", async () => {
    const { payGroupId, team } = await movedInGeneva();
    const renamed = await data.editOperationsTeam(team, {
      name: `Geneva Payroll Team ${team}`,
      country: "CH",
      region: "CH-GE",
    });
    if (!renamed.ok) throw new Error(renamed.failure);

    renderAt(`/schedules/${payGroupId}`, data);

    expect(await cellOf(await row("Dec 2026"), "Funding")).toHaveTextContent(
      "Mon 28 Dec",
    );
    expect(await dateTooltipOf("Dec 2026", "Funding")).toBe(
      `Moved from Tue 29 Dec (Geneva Day: Geneva Payroll Team ${team}, CH-GE)`,
    );
  });
});

describe("a replacing Draft's changed date", () => {
  it("is bold, with a tooltip giving the Live date it replaces", async () => {
    // Dec goes Live in LU, then the Payroll provider moves to SI, whose 29 Dec is a Holiday, so Funding moves to Mon 28 Dec.
    const added = await addSchedulablePayGroup(owner, data, "LU");
    await holdCountryYears(owner, "LU", { 2026: {}, 2027: {} });
    await holdCountryYears(owner, "SI", {
      2026: { Midwinter: "2026-12-29" },
      2027: {},
    });
    await generate(added.payGroupId, "2026-12-01", "2026-12-01");
    await approveAll(added.payGroupId);
    await movePayrollProvider(added.payrollProviderId, "SI");
    await generate(added.payGroupId, "2026-12-01", "2026-12-01");

    renderAt(`/schedules/${added.payGroupId}`, data);

    const december = await row("Dec 2026");
    const funding = await cellOf(december, "Funding");
    expect(within(funding).getByText("Mon 28 Dec").tagName).toBe("STRONG");
    expect(await dateTooltipOf("Dec 2026", "Funding")).toBe(
      "Live: Tue 29 DecMoved from Tue 29 Dec (Midwinter: Payroll provider, SI)",
    );
    // The Pay date didn't change, so isn't bold.
    const payDate = await cellOf(december, "Pay date");
    expect(payDate.querySelector("strong")).not.toBeInTheDocument();
  });
});
