import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { serverError } from "@poc/ui/react-router.testing";
import { findToast } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Country } from "@poc/ui/lib/countries";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { chooseYear, expectYear } from "../test/choose-year";
import { location, renderAt } from "../test/render";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  holdCountryYears,
} from "../test/schedules";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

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

const pane = () => screen.findByRole("region", { name: "Selected Pay group" });

async function grid() {
  return within(
    await within(await pane()).findByRole("table", { name: "Schedules" }),
  );
}

async function row(label: string) {
  const cell = (await grid()).getByText(label, {
    selector: "[data-pay-period] *, [data-pay-period]",
  });
  return cell.closest("tr")!;
}

/**
 * Waits for the row labelled `label` to show `status`, once an approval or
 * discard has revalidated the page: as long as a `findBy…` waits
 * (vitest.setup.ts), where `expect.poll`'s 1 s falls short of the action
 * and loaders against Postgres while the test files run side by side.
 */
async function untilStatus(label: string, status: string) {
  await waitFor(async () =>
    expect((await row(label)).dataset.status).toBe(status),
  );
}

async function rowsText() {
  return (await grid())
    .getAllByRole("row")
    .slice(1)
    .filter((tr) => !tr.hasAttribute("data-month"))
    .map((tr) =>
      [...tr.querySelectorAll("td")].map((td) => td.textContent ?? ""),
    );
}

async function approveAll(payGroupId: string) {
  const ids = (await data.listSchedules(payGroupId)).flatMap(({ draft }) =>
    draft ? [draft.id] : [],
  );
  const approved = await data.approveSchedules(payGroupId, ids);
  if (!approved.ok) throw new Error(approved.failure);
}

async function liveAndReplaced(from: Country, to: Country) {
  const added = await addSchedulablePayGroup(owner, data, from);
  await holdCountryYears(owner, from, { 2026: {}, 2027: {} });
  await holdCountryYears(owner, to, {
    2026: { Midwinter: "2026-12-29" },
    2027: {},
  });
  await data.generateSchedules(regularCycleOf(added.payGroupId), {
    from: "2026-12-01",
    to: "2026-12-01",
  });
  await approveAll(added.payGroupId);
  await owner
    .updateTable("payrollProviders")
    .set({ country: to })
    .where("id", "=", added.payrollProviderId)
    .execute();
  await data.generateSchedules(regularCycleOf(added.payGroupId), {
    from: "2026-12-01",
    to: "2027-01-01",
  });
  return added;
}

describe("approving Drafts from the Schedules tab", () => {
  it("marks each Draft New or Replaces version n, with its changed dates beside their Live ones and its changed inputs named", async () => {
    const { payGroupId } = await liveAndReplaced("FR", "BE");

    renderAt(`/schedules/${payGroupId}`, data);

    const december = await row("Dec 2026");
    expect(december).toHaveAttribute("data-status", "draft");
    expect(within(december).getByText("Draft · Replaces v1")).toBeVisible();
    expect(
      within(december).getByText("Payroll provider’s Country FR → BE"),
    ).toBeVisible();
    const chip = (name: string) =>
      december.querySelector(`[data-milestone="${name}"]`);
    expect(chip("Funding")).toHaveTextContent("Funding Tue 29 Dec Mon 28 Dec");
    expect(chip("Pay date")).toHaveTextContent("Pay date Thu 31 Dec");
    const january = await row("Jan 2027");
    expect(within(january).getByText("Draft · New")).toBeVisible();
  });

  it("chooses or unchooses every Draft at once from the header, which shows some chosen as mixed", async () => {
    const { payGroupId } = await liveAndReplaced("ME", "MK");
    renderAt(`/schedules/${payGroupId}`, data);

    const all = await within(await pane()).findByRole("checkbox", {
      name: "Choose all",
    });
    const each = async () =>
      ["Dec 2026", "Jan 2027"].map(async (label) =>
        within(await row(label))
          .getByRole("checkbox", { name: `Choose ${label}` })
          .getAttribute("aria-checked"),
      );
    const states = async () => Promise.all(await each());

    expect(all).toHaveAttribute("aria-checked", "true");
    fireEvent.click(all);
    expect(await states()).toEqual(["false", "false"]);
    expect(all).toHaveAttribute("aria-checked", "false");
    fireEvent.click(all);
    expect(await states()).toEqual(["true", "true"]);

    fireEvent.click(
      within(await row("Jan 2027")).getByRole("checkbox", {
        name: "Choose Jan 2027",
      }),
    );
    expect(all).toHaveAttribute("aria-checked", "mixed");
    fireEvent.click(all);
    expect(await states()).toEqual(["true", "true"]);
  });

  it("ticks every Draft, and approves the chosen ones once confirmed", async () => {
    const { payGroupId } = await liveAndReplaced("SE", "NO");
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2027-02-01",
      to: "2027-02-01",
    });
    renderAt(`/schedules/${payGroupId}`, data);

    fireEvent.click(
      within(await row("Feb 2027")).getByRole("checkbox", {
        name: "Choose Feb 2027",
      }),
    );
    fireEvent.click(
      await within(await pane()).findByRole("button", {
        name: "Approve 2: 1 new, 1 replace Live",
      }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Approve 2 Schedules?",
    });
    expect(dialog).toHaveTextContent(
      "1 is new, and becomes Live as version 1. 1 replaces its Live Schedule. You can’t undo this. To change one later, generate it again and approve what replaces it.",
    );
    expect(dialog).toHaveTextContent("Dec 2026 replaces version 1");
    expect(dialog).toHaveTextContent("Funding: Tue 29 Dec → Mon 28 Dec");
    expect(dialog).toHaveTextContent("Payroll provider’s Country SE → NO");
    expect(dialog).not.toHaveTextContent("Jan 2027");
    fireEvent.click(within(dialog).getByRole("button", { name: "Approve" }));

    await untilStatus("Dec 2026", "live");
    expect((await row("Jan 2027")).dataset.status).toBe("live");
    expect((await row("Feb 2027")).dataset.status).toBe("draft");
    expect(
      (await data.listSchedules(payGroupId)).map(({ first, versions }) => [
        first,
        versions.map(({ number, state }) => `${state} ${number}`),
      ]),
    ).toEqual([
      ["2026-12-01", ["live 2", "superseded 1"]],
      ["2027-01-01", ["live 1"]],
      ["2027-02-01", []],
    ]);
  });

  it("opens a Live period's versions beneath it", async () => {
    const { payGroupId } = await liveAndReplaced("IT", "AT");
    await approveAll(payGroupId);
    renderAt(`/schedules/${payGroupId}`, data);

    const december = await row("Dec 2026");
    expect(december).toHaveAttribute("data-status", "live");
    fireEvent.click(within(december).getByRole("button", { name: /Dec 2026/ }));

    expect(await rowsText()).toEqual(
      expect.arrayContaining([
        [
          "",
          "Thu 31 Dec",
          "",
          "Version 2 LiveApproved by Alice, 11 Dec 2026Pay run",
          "Funding Mon 28 DecPay date Thu 31 Dec",
        ],
        [
          "",
          "Thu 31 Dec",
          "",
          "Version 1 SupersededApproved by Alice, 11 Dec 2026",
          "Funding Tue 29 DecPay date Thu 31 Dec",
        ],
      ]),
    );
    fireEvent.click(within(december).getByRole("button", { name: /Dec 2026/ }));
    expect(await rowsText()).toHaveLength(2);
  });

  it("links each Live Schedule, and no Draft or Superseded one, to its Pay run in Track", async () => {
    const { payGroupId } = await liveAndReplaced("PT", "RO");
    await approveAll(payGroupId);
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2027-02-01",
      to: "2027-02-01",
    });
    const liveOf = async (first: string) =>
      (await data.listSchedules(payGroupId))
        .find((period) => period.first === first)!
        .versions.find(({ state }) => state === "live")!.id;
    const [december, january] = [
      await liveOf("2026-12-01"),
      await liveOf("2027-01-01"),
    ];
    renderAt(`/schedules/${payGroupId}`, data, {
      shellOrigin: "https://shell.example",
    });
    const payRunLink = (tr: HTMLElement) =>
      within(tr).queryByRole("link", { name: "Pay run" });

    expect(payRunLink(await row("Dec 2026"))).toHaveAttribute(
      "href",
      `https://shell.example/track/schedules/${december}`,
    );
    expect(payRunLink(await row("Dec 2026"))).toHaveAttribute("target", "_top");
    expect(payRunLink(await row("Jan 2027"))).toHaveAttribute(
      "href",
      `https://shell.example/track/schedules/${january}`,
    );
    expect(payRunLink(await row("Feb 2027"))).toBeNull();

    fireEvent.click(
      within(await row("Dec 2026")).getByRole("button", { name: /Dec 2026/ }),
    );
    const version = async (number: number) =>
      (await grid())
        .getAllByRole("row")
        .find((tr) => tr.dataset.version === String(number))!;
    expect(payRunLink(await version(2))).toHaveAttribute(
      "href",
      `https://shell.example/track/schedules/${december}`,
    );
    expect(payRunLink(await version(1))).toBeNull();
  });

  it("links a Live Schedule replaced by a Draft only from its own version's row", async () => {
    const { payGroupId } = await liveAndReplaced("SK", "SI");
    const live = (await data.listSchedules(payGroupId))
      .find((period) => period.first === "2026-12-01")!
      .versions.find(({ state }) => state === "live")!.id;
    renderAt(`/schedules/${payGroupId}`, data, {
      shellOrigin: "https://shell.example",
    });

    const december = await row("Dec 2026");
    expect(
      within(december).queryByRole("link", { name: "Pay run" }),
    ).toBeNull();
    fireEvent.click(within(december).getByRole("button", { name: /Dec 2026/ }));
    const version = (await grid())
      .getAllByRole("row")
      .find((tr) => tr.dataset.version === "1")!;
    expect(
      within(version).getByRole("link", { name: "Pay run" }),
    ).toHaveAttribute("href", `https://shell.example/track/schedules/${live}`);
  });

  describe("approves nothing", () => {
    async function approveEverything() {
      fireEvent.click(
        await within(await pane()).findByRole("button", {
          name: /^Approve \d/,
        }),
      );
      const dialog = await screen.findByRole("dialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Approve" }));
      // The dialog stays open to say so.
      return within(dialog).findByRole("alert");
    }

    async function versionsOf(payGroupId: string) {
      return (await data.listSchedules(payGroupId)).map(
        ({ versions }) => versions.length,
      );
    }

    it("if a chosen Draft was replaced since the page loaded, asking to reload", async () => {
      const { payGroupId } = await liveAndReplaced("DK", "FI");
      renderAt(`/schedules/${payGroupId}`, data);
      await row("Jan 2027");
      await holdCountryYears(
        owner,
        "FI",
        { 2027: { Midwinter: "2027-01-27" } },
        2,
      );
      await data.generateSchedules(regularCycleOf(payGroupId), {
        from: "2027-01-01",
        to: "2027-01-01",
      });

      expect(await approveEverything()).toHaveTextContent(
        "Some of these Drafts have changed since the page loaded. Reload to see them as they are now.",
      );
      expect(await versionsOf(payGroupId)).toEqual([1, 0]);
    });

    it("if the Pay group was Archived since the page loaded", async () => {
      const { payGroupId } = await liveAndReplaced("ES", "PL");
      renderAt(`/schedules/${payGroupId}`, data);
      await row("Jan 2027");
      await owner
        .updateTable("payGroups")
        .set({ archived: true })
        .where("id", "=", payGroupId)
        .execute();

      expect(await approveEverything()).toHaveTextContent(
        "This Pay group has been Archived, so its Schedules can’t be approved.",
      );
      expect(await versionsOf(payGroupId)).toEqual([1, 0]);
    });

    it("if its Legal Entity was Archived since the page loaded", async () => {
      const { payGroupId, legalEntityId } = await liveAndReplaced("CZ", "GR");
      renderAt(`/schedules/${payGroupId}`, data);
      await row("Jan 2027");
      await owner
        .updateTable("legalEntities")
        .set({ archived: true })
        .where("id", "=", legalEntityId)
        .execute();

      expect(await approveEverything()).toHaveTextContent(
        "This Pay group’s Legal Entity has been Archived, so its Schedules can’t be approved.",
      );
      expect(await versionsOf(payGroupId)).toEqual([1, 0]);
    });

    it("if a chosen period is wholly past", async () => {
      const { payGroupId } = await liveAndReplaced("HU", "LU");
      renderAt(`/schedules/${payGroupId}`, data);
      await row("Jan 2027");
      vi.setSystemTime(new Date("2027-01-01T00:00:00Z"));

      expect(await approveEverything()).toHaveTextContent(
        "A chosen Pay period is past now. Reload to see today’s.",
      );
      expect(await versionsOf(payGroupId)).toEqual([1, 0]);
    });
  });
});

describe("Out of date Drafts, and discarding Drafts", () => {
  async function fourDrafts(country: Country) {
    const added = await addSchedulablePayGroup(owner, data, country);
    await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
    await data.generateSchedules(regularCycleOf(added.payGroupId), {
      from: "2026-12-01",
      to: "2027-03-01",
    });
    return added;
  }

  async function moveJanuaryAndFebruary(country: Country) {
    await holdCountryYears(
      owner,
      country,
      { 2027: { Midwinter: "2027-01-29", Thaw: "2027-02-26" } },
      2,
    );
  }

  describe("when the server fails", () => {
    const openOn = async (path: string, button: RegExp) => {
      renderAt(path, data, { server: serverError });
      fireEvent.click(
        await within(await pane()).findByRole("button", { name: button }),
      );
      return screen.findByRole("dialog");
    };

    it.each([
      ["Approve", "approve Schedules for", "AT"],
      ["Discard", "discard Drafts of", "CH"],
    ] as const)(
      "keeps the %s dialog open, saying so",
      async (verb, failed, country) => {
        const { payGroupId } = await fourDrafts(country);
        const dialog = await openOn(
          `/schedules/${payGroupId}`,
          new RegExp(`^${verb} \\d`),
        );
        fireEvent.click(within(dialog).getByRole("button", { name: verb }));

        expect(await within(dialog).findByRole("alert")).toHaveTextContent(
          `Couldn’t ${failed} Monthly: something went wrong. Try again.`,
        );
      },
    );

    it("says so in a toast for a Generation's Drafts, as it leaves that tab", async () => {
      const { payGroupId } = await fourDrafts("CZ");
      const [generation] = await data.listGenerations(payGroupId);
      const dialog = await openOn(
        `/schedules/${payGroupId}/generations/${generation!.id}`,
        /^Approve its/,
      );
      fireEvent.click(within(dialog).getByRole("button", { name: "Approve" }));

      expect(await findToast("alert")).toHaveTextContent(
        "Couldn’t approve Schedules for Monthly: something went wrong. Try again.",
      );
    });
  });

  it("marks a Draft Out of date once its inputs change, in red", async () => {
    const { payGroupId } = await fourDrafts("PT");
    await moveJanuaryAndFebruary("PT");

    renderAt(`/schedules/${payGroupId}`, data);

    const january = await row("Jan 2027");
    expect(january).toHaveAttribute("data-status", "draft");
    expect(january).toHaveAttribute("data-out-of-date", "true");
    expect(
      within(january).getByText("Draft · New · Out of date"),
    ).toHaveAttribute("data-tone", "critical");
    expect(await row("Dec 2026")).not.toHaveAttribute("data-out-of-date");
  });

  it("approves nothing with an Out of date Draft chosen, naming them, and Generate again opens on their range", async () => {
    const { payGroupId } = await fourDrafts("IE");
    renderAt(`/schedules/${payGroupId}?q=payroll`, data);
    await row("Jan 2027");
    await moveJanuaryAndFebruary("IE");

    fireEvent.click(
      await within(await pane()).findByRole("button", {
        name: "Approve 4: 4 new, 0 replace Live",
      }),
    );
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Approve",
      }),
    );

    const refusal = await within(screen.getByRole("dialog")).findByRole(
      "alert",
    );
    expect(refusal).toHaveTextContent(
      "Jan 2027 and Feb 2027 are Out of date: generate them again to approve them.",
    );
    expect(
      (await data.listSchedules(payGroupId)).every(
        ({ versions }) => versions.length === 0,
      ),
    ).toBe(true);
    fireEvent.click(
      within(refusal).getByRole("link", { name: "Generate again" }),
    );
    const heading = await within(await pane()).findByRole("heading", {
      name: "Generate Schedules",
    });
    const form = within(heading.closest("form")!);
    expect(form.getByLabelText("From")).toHaveTextContent("Jan 2027");
    expect(form.getByLabelText("To")).toHaveTextContent("Feb 2027");
    expect(location()).toBe(
      `/schedules/generate?payGroup=${payGroupId}&q=payroll&from=2027-01-01&to=2027-02-01`,
    );
  });

  it("says on the page what refused a Generation's Drafts, as it leaves that tab, with Generate again", async () => {
    const { payGroupId } = await fourDrafts("IS");
    const [generation] = await data.listGenerations(payGroupId);
    renderAt(`/schedules/${payGroupId}/generations/${generation!.id}`, data);
    const approve = await within(await pane()).findByRole("button", {
      name: /^Approve its/,
    });
    await moveJanuaryAndFebruary("IS");
    fireEvent.click(approve);
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Approve",
      }),
    );

    const refusal = await within(await pane()).findByRole("alert");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(refusal).toHaveTextContent("Jan 2027 and Feb 2027 are Out of date");
    expect(
      within(refusal).getByRole("link", { name: "Generate again" }),
    ).toBeVisible();
  });

  it("closes the dialog to show the Drafts as they are now, on Reload", async () => {
    const { payGroupId } = await fourDrafts("HR");
    renderAt(`/schedules/${payGroupId}`, data);
    await row("Jan 2027");
    await moveJanuaryAndFebruary("HR");
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2027-01-01",
      to: "2027-01-01",
    });
    fireEvent.click(
      await within(await pane()).findByRole("button", { name: /^Discard \d/ }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Discard" }));
    fireEvent.click(await dialog.findByRole("link", { name: "Reload" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await row("Jan 2027")).toBeVisible();
  });

  it("discards the chosen Drafts once confirmed", async () => {
    const { payGroupId } = await fourDrafts("NL");
    renderAt(`/schedules/${payGroupId}`, data);

    fireEvent.click(
      within(await row("Feb 2027")).getByRole("checkbox", {
        name: "Choose Feb 2027",
      }),
    );
    fireEvent.click(
      await within(await pane()).findByRole("button", { name: "Discard 3" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Discard 3 Drafts?",
    });
    expect(dialog).toHaveAccessibleDescription(
      "Any Live Schedules for their Pay periods stay. You can’t undo this, but you can generate them again.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Discard" }));
    fireEvent.click(
      await screen.findByRole("switch", { name: "Periods without a Schedule" }),
    );

    await untilStatus("Dec 2026", "none");
    expect((await row("Jan 2027")).dataset.status).toBe("none");
    expect((await row("Feb 2027")).dataset.status).toBe("draft");
    expect((await row("Mar 2027")).dataset.status).toBe("none");
    expect(
      (await data.listSchedules(payGroupId)).map(({ first }) => first),
    ).toEqual(["2027-02-01"]);
  });

  const viewButton = async (name: string) =>
    within(within(await pane()).getByRole("group", { name: "View" })).getByRole(
      "button",
      { name },
    );

  const tonesOn = async (label: string) =>
    within(within(await pane()).getByRole("group", { name: label }))
      .queryAllByRole("button")
      .flatMap((button) => button.dataset.tone ?? []);

  it("stays on Month, on the month shown, after approving from it", async () => {
    const { payGroupId } = await fourDrafts("RO");
    renderAt(`/schedules/${payGroupId}`, data);
    await row("Dec 2026");

    fireEvent.click(await viewButton("Month"));
    fireEvent.click(
      within(await pane()).getByRole("button", { name: "Next month" }),
    );
    expect(await tonesOn("Friday 29 January 2027")).toEqual(["progress"]);
    fireEvent.click(
      await within(await pane()).findByRole("button", {
        name: "Approve 4: 4 new, 0 replace Live",
      }),
    );
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Approve",
      }),
    );

    await waitFor(async () =>
      expect(await tonesOn("Friday 29 January 2027")).toEqual(["success"]),
    );
    expect(await viewButton("Month")).toHaveAttribute("aria-pressed", "true");
    expect(
      within(await pane()).getByRole("heading", { name: "January 2027" }),
    ).toBeInTheDocument();
  });

  it("stays on Year, on the year shown, after discarding from it", async () => {
    const { payGroupId } = await fourDrafts("BG");
    renderAt(`/schedules/${payGroupId}`, data);
    await row("Dec 2026");

    fireEvent.click(await viewButton("Year"));
    await chooseYear("2027");
    const payDay = async () =>
      within(await pane()).getByRole("button", {
        name: "Friday 29 January 2027",
      });
    expect(await payDay()).toHaveAttribute("data-mark", "pay-date");
    fireEvent.click(
      await within(await pane()).findByRole("button", { name: "Discard 4" }),
    );
    fireEvent.click(
      within(
        await screen.findByRole("dialog", { name: "Discard 4 Drafts?" }),
      ).getByRole("button", { name: "Discard" }),
    );

    // The discard, then the page's revalidation, each with a wait of its
    // own: on a loaded run, the two together can outlast one.
    expect(await screen.findByText(/^Discarded 4 Drafts of /)).toBeVisible();
    await waitFor(async () =>
      expect(await payDay()).not.toHaveAttribute("data-mark"),
    );
    expect(await viewButton("Year")).toHaveAttribute("aria-pressed", "true");
    expectYear("2027");
  });

  it("counts each Pay group's Drafts and Out of date ones in the list", async () => {
    const { payGroupId, legalEntityId } = await fourDrafts("SK");
    await moveJanuaryAndFebruary("SK");
    const { legalName } = (await data.findLegalEntity(legalEntityId))!;

    renderAt(
      `/schedules/${payGroupId}?q=${encodeURIComponent(legalName)}`,
      data,
    );

    const listed = await screen.findByRole("list", { name: legalName });
    expect(listed).toHaveTextContent(
      "No Live Schedules · 4 Drafts · 2 Out of date",
    );
  });
});

describe("approving Drafts across Cycles", () => {
  async function draftsWithQuarterlyBonus(country: Country) {
    const added = await addSchedulablePayGroup(owner, data, country);
    await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
    const bonus = await addSupplementaryCycle(owner, data, added, {
      name: "Quarterly bonus",
    });
    await data.generateSchedules(regularCycleOf(added.payGroupId), {
      from: "2026-12-01",
      to: "2027-01-01",
    });
    await data.generateSchedules(bonus.cycle, {
      from: "2026-10-01",
      to: "2027-01-01",
    });
    return { ...added, ...bonus };
  }

  it("ticks every Cycle's Drafts on the one approval bar, and approves the chosen ones together", async () => {
    const { payGroupId, cycle } = await draftsWithQuarterlyBonus("EE");
    renderAt(`/schedules/${payGroupId}`, data);

    fireEvent.click(
      within(await row("Jan – Mar 2027")).getByRole("checkbox", {
        name: "Choose Jan – Mar 2027",
      }),
    );
    fireEvent.click(
      await within(await pane()).findByRole("button", {
        name: "Approve 3: 3 new, 0 replace Live",
      }),
    );
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Approve",
      }),
    );

    await untilStatus("Oct – Dec 2026", "live");
    expect((await row("Dec 2026")).dataset.status).toBe("live");
    expect((await row("Jan 2027")).dataset.status).toBe("live");
    expect((await row("Jan – Mar 2027")).dataset.status).toBe("draft");
    expect(
      (await data.listCycleSchedules(cycle)).map(({ first, versions }) => [
        first,
        versions.length,
      ]),
    ).toEqual([
      ["2026-10-01", 1],
      ["2027-01-01", 0],
    ]);
  });

  it("approves nothing with Out of date Drafts of several Cycles chosen, naming them, with Generate again for each Cycle on its range", async () => {
    const { payGroupId, cycleId } = await draftsWithQuarterlyBonus("LV");
    renderAt(`/schedules/${payGroupId}?q=payroll`, data);
    await row("Oct – Dec 2026");
    await holdCountryYears(owner, "LV", { 2026: { Jāņi: "2026-12-31" } }, 2);

    fireEvent.click(
      await within(await pane()).findByRole("button", {
        name: "Approve 4: 4 new, 0 replace Live",
      }),
    );
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Approve",
      }),
    );

    const refusal = await within(screen.getByRole("dialog")).findByRole(
      "alert",
    );
    expect(refusal).toHaveTextContent(
      "Dec 2026 and Quarterly bonus Oct – Dec 2026 are Out of date: generate them again to approve them.",
    );
    expect(
      within(refusal).getByRole("link", { name: "Generate again: Regular" }),
    ).toHaveAttribute(
      "href",
      `/schedules/generate?payGroup=${payGroupId}&q=payroll&from=2026-12-01&to=2026-12-01`,
    );
    fireEvent.click(
      within(refusal).getByRole("link", {
        name: "Generate again: Quarterly bonus",
      }),
    );
    const heading = await within(await pane()).findByRole("heading", {
      name: "Generate Schedules",
    });
    const form = within(heading.closest("form")!);
    expect(form.getByLabelText("Cycle")).toHaveTextContent("Quarterly bonus");
    expect(form.getByLabelText("From")).toHaveTextContent("Oct – Dec 2026");
    expect(form.getByLabelText("To")).toHaveTextContent("Oct – Dec 2026");
    expect(location()).toBe(
      `/schedules/generate?payGroup=${payGroupId}&q=payroll&cycle=${cycleId}&from=2026-10-01&to=2026-10-01`,
    );
  });
});
