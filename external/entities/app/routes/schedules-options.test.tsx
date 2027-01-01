import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { regularCycleOf } from "../lib/schedules/schedule-keys";
import { chooseYear } from "../test/choose-year";
import { location, renderAt } from "../test/render";
import { addSchedulablePayGroup, holdCountryYears } from "../test/schedules";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const pane = async () =>
  within(await screen.findByRole("region", { name: "Selected Pay group" }));

const button = async (name: string | RegExp) =>
  (await pane()).findByRole("button", { name });

const toggle = async (name: string) =>
  (await pane()).findByRole("switch", { name });

const reaches = (address: string) =>
  waitFor(() => expect(location()).toBe(address));

async function scheduled(country: "EE" | "LV" | "MT" | "CY" | "FI") {
  const added = await addSchedulablePayGroup(owner, data, country);
  await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
  const generated = await data.generateSchedules(
    regularCycleOf(added.payGroupId),
    { from: "2026-12-01", to: "2027-01-01" },
  );
  if (!generated.ok) throw new Error(generated.failure);
  return { ...added, page: `/schedules/${added.payGroupId}` };
}

describe("the Schedules tab's options in the address", () => {
  it("puts each choice there, and takes it out again at its default", async () => {
    const { page } = await scheduled("EE");
    renderAt(`${page}?q=payroll`, data);

    fireEvent.click(await toggle("Periods without a Schedule"));
    await reaches(`${page}?q=payroll&unscheduled`);
    fireEvent.click(await toggle("Periods without a Schedule"));
    await reaches(`${page}?q=payroll`);

    fireEvent.click(await toggle("Show Archived"));
    await reaches(`${page}?q=payroll&archived-cycles`);
    fireEvent.click(await toggle("Show Archived"));

    fireEvent.click(await button("Regular"));
    await reaches(`${page}?q=payroll&hide=regular`);
    fireEvent.click(await button("Regular"));

    fireEvent.click(await button("Month"));
    fireEvent.click(await button("Next month"));
    await reaches(`${page}?q=payroll&view=month&month=2027-01`);
    fireEvent.click(await button("Today"));
    fireEvent.click(await button(/^Legal Entity/));
    await reaches(`${page}?q=payroll&view=month&hide-holidays=legalEntity`);

    fireEvent.click(await button("Year"));
    await chooseYear("2027");
    await reaches(
      `${page}?q=payroll&view=year&year=2027&hide-holidays=legalEntity`,
    );
  });

  it("opens as a link says", async () => {
    const { page } = await scheduled("LV");
    renderAt(
      `${page}?view=month&month=2027-01&hide=regular&hide-holidays=legalEntity&archived-cycles`,
      data,
    );

    expect(
      await (await pane()).findByRole("heading", { name: "January 2027" }),
    ).toBeInTheDocument();
    expect(await button("Month")).toHaveAttribute("aria-pressed", "true");
    expect(await button("Regular")).toHaveAttribute("aria-pressed", "false");
    expect(await button(/^Legal Entity/)).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(await toggle("Show Archived")).toBeChecked();
  });

  it("shows today's month for one the calendar doesn't reach", async () => {
    const { page } = await scheduled("MT");
    renderAt(`${page}?view=month&month=2031-01`, data);

    expect(
      await (await pane()).findByRole("heading", { name: "December 2026" }),
    ).toBeInTheDocument();
  });

  it("goes to the other tabs, and to another Pay group but for its hidden Cycles", async () => {
    const { page, payGroupId } = await scheduled("CY");
    const other = await scheduled("FI");
    renderAt(`${page}?q=payroll&view=year&hide=regular&unscheduled`, data);

    expect(
      await (await pane()).findByRole("link", { name: "Changes" }),
    ).toHaveAttribute(
      "href",
      `/schedules/${payGroupId}/changes?q=payroll&view=year&hide=regular&unscheduled`,
    );
    const link = screen
      .getAllByRole("link")
      .find((each) => each.getAttribute("href")?.startsWith(other.page))!;
    fireEvent.click(link);
    await reaches(`${other.page}?q=payroll&view=year&unscheduled`);
    expect(await button("Regular")).toHaveAttribute("aria-pressed", "true");
  });
});
