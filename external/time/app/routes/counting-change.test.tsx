import { memoryPublisher } from "@poc/events/server";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { createEntitlementsData } from "../data/entitlements.server";
import { type Counting, noCarryOver, type TypeSettings } from "../lib/policies";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { ownerGrants, toolFixtures, type Worker } from "../test/tool-fixtures";

// A Type that changes how it counts, per Occasion on either side (ADR
// 0103), as the Policy's dialog says it before it's saved, and as its
// Worker and their Approver then read it, never as "Occasion" or "Case".
// Each case has a Type and Worker of its own.

const team = await toolFixtures();
const { time, policies, approver } = team;
const entitlements = createEntitlementsData(
  team.db,
  team.alice,
  memoryPublisher(),
);
const today = "2026-06-15";

const settings = (counting: Counting): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting,
});
const perOccasion = settings({
  per: "occasion",
  unit: "days",
  proRate: false,
  gives: { allowance: 3, deadline: null, mostBlocks: null },
});
const perYear = settings({
  per: "leaveYear",
  allowance: 10,
  carryOver: noCarryOver,
});

const asOwner = (worker: Worker) => ({
  email: worker.email,
  grants: ownerGrants(worker),
  policies,
  timeOff: team.timeOffOf(worker),
  today,
});
const asApprover = (worker: Worker) => ({
  email: "approver@example.com",
  grants: {
    [`worker:${worker.id}`]: ["can_view", "can_manage_time", "can_decide_time"],
  } as ReturnType<typeof ownerGrants>,
  policies,
  timeOff: approver,
  today,
});
const asAdministrator = {
  email: team.alice.email,
  policies,
  entitlements,
  today,
};

/** Opens the page at `url` afresh, in place of any before. */
function opened(url: string, as: Parameters<typeof renderAt>[2]) {
  cleanup();
  renderAt(url, time, as);
}

let made = 0;
let name: string;
let typeId: string;
let worker: Worker;

const counts = async (as: TypeSettings) => {
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(id, typeId, as);
};
const asked = (firstDay: string, date?: string) =>
  team.added(
    worker,
    {
      typeId,
      firstDay,
      lastDay: firstDay,
      ...(date && { newOccasion: { date } }),
    },
    today,
  );

beforeEach(async () => {
  name = `Bereavement ${++made}`;
  typeId = (await team.offered(name, "leave", perOccasion)).id;
  worker = await team.aWorker();
});

const saysNeither = () =>
  expect(document.body.textContent).not.toMatch(/\bcase\b|occasion/i);

describe("the Type's dialog", () => {
  const dialogOf = async () => {
    opened("/policies/default", asAdministrator);
    fireEvent.click(
      await screen.findByRole("button", { name: new RegExp(`^${name}: `) }),
    );
    return within(await screen.findByRole("dialog"));
  };
  const chooses = (form: ReturnType<typeof within>, way: RegExp) =>
    fireEvent.click(form.getByRole("radio", { name: way }));
  const savingNote = (form: ReturnType<typeof within>) =>
    form.findByRole("note", { name: "If you save" });

  it("says above Save what a change does, and what taking the Type off does, then saves at once", async () => {
    await asked("2026-07-06", "2026-06-05");
    const form = await dialogOf();
    const some =
      "1 Worker has some left for something already here. They can’t take any more of it.Changing it back restores all of this.";

    expect(
      await form.findByRole("note", {
        name: "If you choose “Stop offering”",
      }),
    ).toHaveTextContent(some);
    expect(form.queryByRole("note", { name: "If you save" })).toBeNull();

    chooses(form, /^Per Leave year/);
    expect(await savingNote(form)).toHaveTextContent(`If you save:${some}`);
    fireEvent.change(form.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "10" },
    });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByRole("button", {
        name: new RegExp(`^${name}: 10 days a year`),
      }),
    ).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says what leave and Adjustments stop counting, only while per Occasion is chosen", async () => {
    await counts(perYear);
    await asked("2026-07-06");
    await entitlements.addAdjustment(
      {
        workerId: worker.id,
        typeId,
        leaveYear: "this",
        days: 1,
        reason: "Kept",
      },
      today,
    );
    const form = await dialogOf();
    expect(form.queryByRole("note")).toBeNull();

    chooses(form, /^Per Occasion/);
    const note = await savingNote(form);
    expect(note).toHaveTextContent(
      "Leave already entered, for 1 Worker, will count against nothing.1 Adjustment stops counting.Changing it back restores all of this.",
    );

    chooses(form, /^Per Leave year/);
    expect(form.queryByRole("note")).toBeNull();
  });

  it("says leave already taken counts at once when Rolling periods start, or run the other way", async () => {
    const once =
      "Leave already taken counts at once, and may show some Workers as over.Changing it back restores all of this.";
    await counts(perYear);
    await asked("2026-07-06");
    let form = await dialogOf();
    chooses(form, /^Per Rolling period/);
    expect(await savingNote(form)).toHaveTextContent(once);

    await counts({
      ...perYear,
      counting: {
        per: "rolling",
        allowance: 5,
        length: { count: 12, unit: "months" },
        runs: "backward",
        proRate: true,
      },
    });
    form = await dialogOf();
    expect(form.queryByRole("note", { name: "If you save" })).toBeNull();
    const runs = "Rolling period runs";
    await chooseOption(form, runs, "from the first day taken");
    expect(await savingNote(form)).toHaveTextContent(once);
    await chooseOption(form, runs, "back from each day taken");
    expect(form.queryByRole("note", { name: "If you save" })).toBeNull();
  });

  it("says the unit what's here keeps, and nothing where the Type isn't in use", async () => {
    const unused = await dialogOf();
    chooses(unused, /^Hours/);
    await screen.findByRole("dialog");
    expect(unused.queryByRole("note")).toBeNull();

    await asked("2026-07-06", "2026-06-05");
    const form = await dialogOf();
    chooses(form, /^Hours/);

    expect(await savingNote(form)).toHaveTextContent(
      "Anything already here keeps counting in Working days.",
    );
  });

  it("says it for a Policy being set up in one go too", async () => {
    await asked("2026-07-06", "2026-06-05");
    opened("/policies", asAdministrator);
    fireEvent.click(
      await screen.findByRole("button", { name: "Add a Policy" }),
    );
    const adding = within(await screen.findByRole("dialog"));
    fireEvent.click(adding.getByRole("combobox", { name: "Country" }));
    fireEvent.click(await screen.findByRole("option", { name: "Tonga" }));
    fireEvent.click(adding.getByRole("button", { name: "Set it up…" }));
    const wizard = within(await screen.findByRole("dialog"));
    for (let step = 0; step < 2; step++) {
      const next = await wizard.findByRole("button", { name: "Next" });
      await waitFor(() => expect(next).toBeEnabled());
      fireEvent.click(next);
    }
    fireEvent.click(
      within(wizard.getByRole("listitem", { name })).getByRole("button", {
        name: "Change",
      }),
    );
    const form = within(
      await screen.findByRole("dialog", { name: `${name} in Tonga` }),
    );
    chooses(form, /^Per Leave year/);

    expect(
      await form.findByRole("note", { name: "Once this Policy is added" }),
    ).toHaveTextContent("1 Worker has some left for something already here.");
  });
});

describe("what the Worker and their Approver read", () => {
  const cardRows = async () => {
    const cards = within(
      await screen.findByRole("region", { name: "Balances" }),
    ).getAllByRole("listitem", { name });
    return cards.flatMap((card) =>
      within(card)
        .queryAllByRole("listitem")
        .map((row) =>
          [...row.querySelectorAll(":scope > :not(button)")]
            .map((part) => part.textContent)
            .join(""),
        ),
    );
  };

  /** The form, once `day` is clicked first and last and the Type chosen. */
  const picked = async (day: string) => {
    for (let click = 0; click < 2; click++) {
      fireEvent.click(
        await screen.findByRole("button", { name: new RegExp(`^${day}`) }),
      );
    }
    const form = within(await screen.findByRole("form", { name: "Time off" }));
    await chooseOption(form, "Type", new RegExp(`^${name}`));
    return form;
  };

  it("keeps a row for what takes no more, saying so unless it's over, and doesn't offer it", async () => {
    await asked("2026-07-06", "2026-06-05");
    for (const day of ["07", "08", "09", "10"]) {
      const first = (await approver.occasions(worker.id, today)).find(
        ({ date }) => date === "2026-06-06",
      );
      if (!first) await asked(`2026-07-${day}`, "2026-06-06");
      else {
        await team.added(
          worker,
          {
            typeId,
            firstDay: `2026-07-${day}`,
            lastDay: `2026-07-${day}`,
            occasionId: first.id,
          },
          today,
        );
      }
    }
    await counts(perYear);

    for (const [page, as] of [
      ["/my-time-off/2026", asOwner(worker)],
      [`/team/${worker.id}/2026`, asApprover(worker)],
    ] as const) {
      opened(page, as);
      expect(await cardRows()).toEqual([
        "5 Jun 2026No more can be taken1 day awaiting a decision",
        "6 Jun 20261 day over4 days awaiting a decision",
      ]);
      expect(screen.queryByText("A fresh amount each time")).toBeNull();
      saysNeither();
    }
    const card = within(
      screen.getByRole("region", { name: "To decide" }),
    ).getByRole("article", { name: /6 Jul/ });
    expect(card).toHaveTextContent("No more can be taken after this.");

    opened("/my-time-off/2026", asOwner(worker));
    const form = await picked("Monday 13 July 2026");
    expect(form.queryByText("Is it for something already here?")).toBeNull();
    expect(form.queryByText("The day it happens or began")).toBeNull();
  });

  it("says what counts against nothing when opened, in the form and on a request's card, and not on the Type's card", async () => {
    await counts(perYear);
    const { id } = await asked("2026-07-06");
    await team.approved(worker, id, today);
    await asked("2026-07-07");
    await counts(perOccasion);
    await asked("2026-07-13", "2026-06-05");
    const pointed = `2 days of ${name} since 16 Jun 2025 don’t count against anything.`;

    for (const [page, as] of [
      ["/my-time-off/2026", asOwner(worker)],
      [`/team/${worker.id}/2026`, asApprover(worker)],
    ] as const) {
      opened(`${page}?timeoff=${id}`, as);
      expect(
        await screen.findByRole("region", { name: "Opened time off" }),
      ).toHaveTextContent("Doesn’t count against anything");
      saysNeither();
    }

    opened(`/team/${worker.id}/2026`, asApprover(worker));
    const decide = within(
      await screen.findByRole("region", { name: "To decide" }),
    );
    const box = (article: RegExp, name: string) =>
      within(decide.getByRole("article", { name: article })).getByRole(
        "group",
        { name },
      );
    // Said beside it, but nothing that approving it agrees to.
    expect(box(/13 Jul/, "Within what they have")).toHaveTextContent(pointed);
    expect(box(/7 Jul/, "1 thing approving it agrees to")).toHaveTextContent(
      "Doesn’t count against anything",
    );
    expect(await cardRows()).toEqual([
      "5 Jun 20262 days left1 day awaiting a decision",
    ]);
    saysNeither();

    opened("/my-time-off/2026", asOwner(worker));
    const form = await picked("Monday 20 July 2026");
    expect(
      form.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent(pointed);
    saysNeither();
  });
});

describe("Entitlements", () => {
  it("says no more can be taken of one in place of what's left, and still takes an Adjustment to it", async () => {
    await asked("2026-07-06", "2026-06-05");
    const cell = async () => {
      opened(`/entitlements?q=${worker.name}`, asAdministrator);
      return screen.findByRole("button", {
        name: new RegExp(`^Adjust ${worker.name}’s ${name}, 5 Jun 2026`),
      });
    };
    expect(await cell()).toHaveTextContent("2 days left");

    await counts(perYear);

    const button = await cell();
    expect(button).toHaveTextContent("No more can be taken");
    expect(button).not.toHaveTextContent("left");
    fireEvent.click(button);
    expect(
      within(await screen.findByRole("dialog")).getByRole("form", {
        name: "Adjustment",
      }),
    ).toBeVisible();
  });
});

describe("the Adjustments made", () => {
  it("lists one made when the Type counted per Leave year as made then", async () => {
    await counts(perYear);
    await entitlements.addAdjustment(
      {
        workerId: worker.id,
        typeId,
        leaveYear: "this",
        days: 1,
        reason: "Kept",
      },
      today,
    );
    const listed = async () => {
      opened(`/entitlements?worker=${worker.id}`, asAdministrator);
      return (await screen.findByText(/“Kept”/)).closest("li")!;
    };
    expect(await listed()).not.toHaveTextContent("made when");

    await counts(perOccasion);

    expect(await listed()).toHaveTextContent(
      "Leave year from 1 Jan 2026, made when it counted per Leave year",
    );
  });
});
