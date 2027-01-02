import { testDb } from "@poc/db/testing";
import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { findToast } from "@poc/ui/testing";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { Insertable } from "kysely";
import { useNudges } from "@poc/nudge/react-router";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { decideAsShown } from "../../db/decide-as-shown.ts";
import { seededAccount } from "../../db/seeded-accounts.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB, WorkerCopies } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { addDays } from "../lib/days";
import { setApprovalWorkflow } from "../test/approval-workflow.ts";
import { chips, filterSwitch, removeFilter } from "../test/list";
import { dialogClosed, dialogOpened } from "../test/dialog";
import { contextOf, location, renderAt as renderPage } from "../test/render";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";
import { worker } from "../test/worker.ts";
import { reading } from "../test/said";
import { action as teamWorkerAction } from "./team-worker-time-off";
import { doesNotCount, noCarryOver } from "../lib/policies";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const policies = createPoliciesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);
const timeOff = createTimeOffData(
  db,
  { id: "auth0|tom", name: "Tom Owner", email: "tom@example.com" },
  memoryPublisher(),
);

const renderAt = (...[url, data, options]: Parameters<typeof renderPage>) =>
  renderPage(url, data, { policies, timeOff, ...options });

const acme = seededAccount("Acme Construction");
const brightside = seededAccount("Brightside Homes");
const sanne = worker("Sanne Visser");
const sione = worker("Sione Taufa");
const brightOne = seededWorkers.find((w) => w.accountId === brightside)!;
const idsOf = (accountId: string | null) =>
  seededWorkers.filter((w) => w.accountId === accountId).map(({ id }) => id);
const namesOf = (id: string | null) =>
  seededWorkers
    .filter((worker) => worker.accountId === id)
    .map((worker) => worker.name)
    .sort((a, b) => a.localeCompare(b));

const on = (ids: readonly string[], relations: readonly string[]): Grants =>
  Object.fromEntries(ids.map((id) => [`worker:${id}`, relations]));
/** What a Workforce manager holds on their Account's Workers. */
const approving = [
  "can_view",
  "account_approver",
  "can_manage_time",
  "can_decide_time",
  "can_approve_as_workforce_manager",
];
/** An Approver of the Workers with `ids`, and of nobody else. */
const approverOf = (...ids: string[]) => ({
  email: "approver@example.com",
  grants: on(ids, approving),
});
/** tom, the Owner of Brightside Homes, who is no Worker. */
const tom = approverOf(...idsOf(brightside));

/** A Worker on Brightside the seed lacks, Archived. */
const archived = {
  id: "01KZ0000000000000000000AR1",
  name: "Arlo Archer",
  role: "Roofer",
  location: "Austin",
  status: "Inactive",
  email: "arloarcher@example.com",
  country: "US",
  region: "US-TX",
  startDate: "2020-01-06",
  accountId: brightside,
  payGroupId: null,
  archived: true,
  version: 2,
} satisfies Insertable<WorkerCopies>;
/** A Worker on an Account Time's Copy doesn't hold yet. */
const elsewhere = {
  ...archived,
  id: "01KZ0000000000000000000EL1",
  name: "Elsie Elsewhere",
  role: "Painter",
  status: "Active",
  accountId: "01KZ0000000000000000000AC1",
  archived: false,
};
/** A Worker FGA knows of, whom Time's Copy doesn't hold yet. */
const lagging = "01KZ0000000000000000000LG1";

let annual: { id: string };
let sickness: { id: string };

beforeAll(async () => {
  await owner
    .insertInto("workerCopies")
    .values([archived, elsewhere])
    .execute();
  // Annual leave needs approval and counts; Sickness needs none.
  const { id: defaultId } = await policies.defaultPolicy();
  for (const [name, family, settings] of [
    [
      "Annual leave",
      "leave",
      {
        approval: true,
        backdating: "none",
        counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
      },
    ],
    [
      "Sickness",
      "absence",
      {
        approval: false,
        backdating: "unlimited",
        counting: doesNotCount,
      },
    ],
  ] as const) {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(defaultId, added.value.id, settings, setUpDay);
    if (name === "Annual leave") annual = added.value;
    else sickness = added.value;
  }
});

/**
 * Adds Time off of `type` for `worker`, as the Worker enters it on 15 June
 * 2026, in `state` once decided.
 */
async function held(
  worker: { id: string },
  type: { id: string },
  firstDay: string,
  lastDay: string,
  state?: "approved" | "declined" | "cancelled",
) {
  const result = await timeOff.addTimeOff(
    {
      workerId: worker.id,
      typeId: type.id,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    "2026-06-15",
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  if (state) {
    await owner
      .updateTable("timeOff")
      .set({ state })
      .where("id", "=", result.value.id)
      .execute();
  }
  return result.value;
}

/** The list's region, once it shows. */
const shown = async () =>
  within(await screen.findByRole("region", { name: "Team" }));
/** Each group's heading and its Workers' names, once they show. */
const groups = async () => {
  const list = await shown();
  const named = { name: /^(?!Filters in use)/ };
  const lists = await list.findAllByRole("list", named);
  return lists.map((group) => [
    group.getAttribute("aria-label"),
    within(group)
      .getAllByRole("link")
      .map((row) => row.querySelector(".font-medium")!.textContent),
  ]);
};
/** The listed Worker `name`'s row. */
const row = async (name: string) =>
  (await shown()).findByRole("link", { name: new RegExp(name) });

/** What approving agrees to, on the `card` of a request, or its row. */
const agreesTo = (card: HTMLElement) =>
  within(card).getByRole("group", {
    name: /approving it agrees to$|^Within what they have$/,
  });

/** Waits for a decided request's `card` to go, for the reason `dialogClosed` gives. */
const cardGone = (card: HTMLElement) =>
  waitFor(() => expect(card).not.toBeInTheDocument());

describe("Team's list", () => {
  it("lists an Approver's Workers under their Account, by name", async () => {
    renderAt("/team", data, tom);

    expect(await groups()).toEqual([["Brightside Homes", namesOf(brightside)]]);
  });

  it("still lists an Approver's one Worker", async () => {
    renderAt("/team", data, approverOf(sanne.id));

    expect(await groups()).toEqual([["Acme Construction", [sanne.name]]]);
    expect(location()).toBe("/team");
  });

  it("shows each Worker's role and Country", async () => {
    renderAt("/team", data, approverOf(sanne.id));

    const sanneRow = within(await row(sanne.name));
    expect(sanneRow.getByText("Site supervisor · Netherlands")).toBeVisible();
    // The flag loads lazily.
    expect(
      await sanneRow.findByRole("img", { name: "Netherlands" }),
    ).toBeVisible();
  });

  it("groups by Account name, Unallocated last, an Account the Copy doesn't hold as Unknown Account", async () => {
    renderAt("/team", data, {
      email: "approver@example.com",
      grants: on(
        [sione.id, elsewhere.id, sanne.id, brightOne.id],
        ["can_manage_time"],
      ),
    });

    expect(await groups()).toEqual([
      ["Acme Construction", [sanne.name]],
      ["Brightside Homes", [brightOne.name]],
      ["Unknown Account", [elsewhere.name]],
      ["Unallocated", [sione.name]],
    ]);
  });

  it("lists nobody but a Worker FGA knows and the Copy doesn't hold yet", async () => {
    renderAt("/team", data, approverOf(lagging));

    expect(await (await shown()).findByText("No Workers yet")).toBeVisible();
  });
});

describe("Team's Nudges", () => {
  beforeEach(() => {
    vi.mocked(useNudges).mockClear();
  });

  // Any Worker's Time off may move the counts and who's off.
  it("refetches the list when a Nudge names any Worker", async () => {
    renderAt("/team", data, tom);

    await groups();
    expect(useNudges).toHaveBeenCalledWith({ kinds: ["worker"] });
  });

  it("refetches a Worker's page when a Nudge names them", async () => {
    renderAt(`/team/${sanne.id}`, data, approverOf(sanne.id));

    await screen.findByRole("region", { name: "Selected Worker" });
    expect(useNudges).toHaveBeenCalledWith({
      kinds: ["worker"],
      id: sanne.id,
    });
  });
});

describe("Team's list, for an Administrator", () => {
  it("lists every Worker in use, ten to a page, by Account name", async () => {
    renderAt("/team", data, { email: "alice@example.com" });

    // Acme Construction has seven, Brightside Homes six.
    expect(await groups()).toEqual([
      ["Acme Construction", namesOf(acme)],
      ["Brightside Homes", namesOf(brightside).slice(0, 3)],
    ]);
    expect((await shown()).getByText(/^1 to 10 of 7\d$/)).toBeInTheDocument();
  });

  it("repeats an Account's heading where a page continues it", async () => {
    renderAt("/team?page=2", data, { email: "alice@example.com" });

    const [first] = await groups();
    expect(first).toEqual(["Brightside Homes", namesOf(brightside).slice(3)]);
  });

  it("ends with the last of the Unallocated Workers", async () => {
    renderAt("/team?page=8", data, { email: "alice@example.com" });

    const all = await groups();
    expect(all.at(-1)).toEqual(["Unallocated", namesOf(null).slice(-3)]);
  });
});

describe("searching and paging Team's list", () => {
  it("searches by name, role or Account name, from the first page", async () => {
    renderAt("/team?page=2", data, { email: "alice@example.com" });
    await groups();

    fireEvent.change((await shown()).getByRole("searchbox"), {
      target: { value: "brightside" },
    });
    fireEvent.submit((await shown()).getByRole("search"));

    await waitFor(() => expect(location()).toBe("/team?q=brightside"));
    expect(await groups()).toEqual([["Brightside Homes", namesOf(brightside)]]);
  });

  it("matches a role", async () => {
    renderAt("/team?q=site%20supervisor", data, approverOf(sanne.id));

    expect(await groups()).toEqual([["Acme Construction", [sanne.name]]]);
  });

  it("says when nothing matches", async () => {
    renderAt("/team?q=zzz", data, tom);

    expect(await (await shown()).findByText(/No Workers match/)).toBeVisible();
  });

  it("pages, keeping the search", async () => {
    renderAt("/team?q=a", data, { email: "alice@example.com" });
    await groups();

    fireEvent.click((await shown()).getByRole("link", { name: "Next page" }));

    await waitFor(() => expect(location()).toBe("/team?q=a&page=2"));
    expect((await shown()).getByText(/^11 to 20 of/)).toBeInTheDocument();
  });
});

describe("Show Archived", () => {
  it("hides Archived Workers until asked, then shows only them", async () => {
    renderAt("/team", data, approverOf(sanne.id, archived.id));
    expect(await groups()).toEqual([["Acme Construction", [sanne.name]]]);

    fireEvent.click(await filterSwitch("Show Archived"));

    await waitFor(() => expect(location()).toBe("/team?archived"));
    expect(await groups()).toEqual([["Brightside Homes", [archived.name]]]);
    expect(chips()).toEqual(["Archived"]);

    removeFilter("Archived");
    await waitFor(() => expect(location()).toBe("/team"));
  });

  it("keeps q, archived and page on a Worker's link, and nothing else", async () => {
    renderAt("/team?q=arlo&archived&timeoff=x", data, {
      email: "alice@example.com",
    });

    expect(await row(archived.name)).toHaveAttribute(
      "href",
      `/team/${archived.id}?q=arlo&archived`,
    );
  });
});

describe("a Worker's page in Team", () => {
  /** The selected Worker's region, once it shows. */
  const page = async () =>
    within(await screen.findByRole("region", { name: "Selected Worker" }));

  it("shows beside the list, with name, role, Country, Account and status, and no Pay group", async () => {
    renderAt(`/team/${sanne.id}`, data, approverOf(sanne.id));

    const header = await page();
    expect(
      await header.findByRole("heading", { level: 2, name: sanne.name }),
    ).toBeVisible();
    expect(header.getByText("Site supervisor")).toBeVisible();
    expect(header.getByText("Active")).toBeVisible();
    expect(header.getByText("Acme Construction")).toBeVisible();
    expect(
      header.getByText("Country", { selector: "dt" }).nextElementSibling,
    ).toHaveTextContent("Utrecht, Netherlands");
    expect(header.queryByText("Pay group")).toBeNull();
    expect(await shown()).toBeTruthy();
  });

  /** The header's detail labelled `label`, if it has one. */
  const detail = (header: ReturnType<typeof within>, label: string) =>
    header.queryByText(label, { selector: "dt" })?.nextElementSibling;

  it("says when the Worker started, and nothing of leaving without a Leaving date", async () => {
    renderAt(`/team/${sanne.id}`, data, approverOf(sanne.id));

    const header = await page();
    expect(
      await header.findByText("Started", { selector: "dt" }),
    ).toBeVisible();
    expect(detail(header, "Started")).toHaveTextContent("15 Mar 2021");
    expect(detail(header, "Leaving")).toBeUndefined();
  });

  it("says when the Worker leaves, once they have a Leaving date", async () => {
    const leaving = worker("Sione Taufa");
    await owner
      .updateTable("workerCopies")
      .set({ leavingDate: "2026-12-31" })
      .where("id", "=", leaving.id)
      .execute();
    try {
      renderAt(`/team/${leaving.id}`, data, approverOf(leaving.id));

      const header = await page();
      expect(
        await header.findByText("Leaving", { selector: "dt" }),
      ).toBeVisible();
      expect(detail(header, "Leaving")).toHaveTextContent("31 Dec 2026");
    } finally {
      await owner
        .updateTable("workerCopies")
        .set({ leavingDate: null })
        .where("id", "=", leaving.id)
        .execute();
    }
  });

  describe("names the Worker's Legal Entity under their dates", () => {
    const shellOrigin = "https://poc.localhost";
    /** Acme Construction Ltd's Pay group, and Recipher Ltd's, an Internal one. */
    const acmeMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG004";
    const recipherMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG001";

    /** Puts Sanne in the Pay group `payGroupId` while `run` runs. */
    const inPayGroup = async (
      payGroupId: string | null,
      run: () => Promise<void>,
    ) => {
      await owner
        .updateTable("workerCopies")
        .set({ payGroupId })
        .where("id", "=", sanne.id)
        .execute();
      try {
        await run();
      } finally {
        await owner
          .updateTable("workerCopies")
          .set({ payGroupId: null })
          .where("id", "=", sanne.id)
          .execute();
      }
    };

    /** The header's Legal entity detail, once it shows. */
    const legalEntity = async () => {
      const header = await page();
      expect(
        await header.findByText("Legal Entity", { selector: "dt" }),
      ).toBeVisible();
      return within(detail(header, "Legal Entity") as HTMLElement);
    };

    it("after Started, linked into Entities for an Administrator", () =>
      inPayGroup(acmeMonthly, async () => {
        renderAt(`/team/${sanne.id}`, data, { shellOrigin });

        const header = await page();
        await header.findByText("Legal Entity", { selector: "dt" });
        expect(
          header.getAllByRole("term").map((term) => term.textContent),
        ).toEqual(["Country", "Started", "Legal Entity"]);
        const link = (await legalEntity()).getByRole("link", {
          name: "Acme Construction Ltd",
        });
        expect(link).toHaveAttribute(
          "href",
          expect.stringContaining("01KJNQKN5K5CZ3Z8HHS8STQ9GN"),
        );
        expect(link).not.toHaveAttribute("aria-disabled");
      }));

    it("linked for a User who may view its Account's Legal Entities", () =>
      inPayGroup(acmeMonthly, async () => {
        renderAt(`/team/${sanne.id}`, data, {
          shellOrigin,
          email: "approver@example.com",
          grants: {
            ...on([sanne.id], approving),
            [`account:${acme}`]: ["can_view_legal_entities"],
          },
        });

        expect(
          (await legalEntity()).getByRole("link", {
            name: "Acme Construction Ltd",
          }),
        ).toBeVisible();
      }));

    it("as text for a User who may not", () =>
      inPayGroup(acmeMonthly, async () => {
        renderAt(`/team/${sanne.id}`, data, {
          shellOrigin,
          ...approverOf(sanne.id),
        });

        const shown = await legalEntity();
        expect(shown.getByText("Acme Construction Ltd")).toBeVisible();
        expect(shown.queryByRole("link")).toBeNull();
      }));

    it("as text for an Internal Legal Entity, unless an Administrator", () =>
      inPayGroup(recipherMonthly, async () => {
        renderAt(`/team/${sanne.id}`, data, {
          shellOrigin,
          email: "approver@example.com",
          grants: {
            ...on([sanne.id], approving),
            [`account:${acme}`]: ["can_view_legal_entities"],
          },
        });

        const shown = await legalEntity();
        expect(shown.getByText("Recipher Ltd")).toBeVisible();
        expect(shown.queryByRole("link")).toBeNull();
      }));

    it("marked Archived when its Pay group is", async () => {
      await owner
        .updateTable("payGroupCopies")
        .set({ archived: true })
        .where("id", "=", acmeMonthly)
        .execute();
      try {
        await inPayGroup(acmeMonthly, async () => {
          renderAt(`/team/${sanne.id}`, data, { shellOrigin });

          expect((await legalEntity()).getByText("Archived")).toBeVisible();
        });
      } finally {
        await owner
          .updateTable("payGroupCopies")
          .set({ archived: false })
          .where("id", "=", acmeMonthly)
          .execute();
      }
    });

    it("as None without a Pay group", async () => {
      renderAt(`/team/${sanne.id}`, data, approverOf(sanne.id));

      expect((await legalEntity()).getByText("None")).toBeVisible();
    });
  });

  it("takes a year", async () => {
    renderAt(`/team/${sanne.id}/2026`, data, approverOf(sanne.id));

    expect(
      await (await page()).findByRole("heading", { name: sanne.name }),
    ).toBeVisible();
  });

  it("goes back to the list, keeping its search", async () => {
    renderAt(`/team/${sanne.id}?q=s&page=2&timeoff=x`, data, {
      email: "alice@example.com",
    });

    fireEvent.click(
      await (await page()).findByRole("link", { name: "Back to Workers" }),
    );

    await waitFor(() => expect(location()).toBe("/team?q=s&page=2"));
  });

  it("has no way back of its own, as the list and the Team tab are beside it", async () => {
    renderAt(`/team/${sanne.id}?q=s`, data, approverOf(sanne.id));

    await (await page()).findByRole("heading", { name: sanne.name });
    // The one a phone's bar has, hidden from md up.
    expect(
      screen
        .getAllByRole("link", { name: /^Back to / })
        .map(({ textContent }) => textContent),
    ).toEqual(["Workers"]);
  });

  it("opens for an Archived Worker", async () => {
    renderAt(`/team/${archived.id}?archived`, data, approverOf(archived.id));

    expect(
      await (await page()).findByRole("heading", { name: archived.name }),
    ).toBeVisible();
  });

  it("shows an Approver's own Worker", async () => {
    renderAt(`/team/${sanne.id}`, data, {
      email: sanne.email,
      grants: {
        ...on(idsOf(acme), approving),
        ...on([sanne.id], [...approving, "owner"]),
      },
    });

    expect(
      await (await page()).findByRole("heading", { name: sanne.name }),
    ).toBeVisible();
    expect(await row(sanne.name)).toBeVisible();
  });

  it("is Not found for a Worker the User can't manage", async () => {
    renderAt(`/team/${sanne.id}`, data, tom);

    expect(
      await screen.findByRole("heading", { name: "Worker not found" }),
    ).toBeVisible();
  });

  it("is Not found for a Worker the User may only view", async () => {
    renderAt(`/team/${sanne.id}`, data, {
      email: "approver@example.com",
      grants: { ...tom.grants, ...on([sanne.id], ["can_view"]) },
    });

    expect(
      await screen.findByRole("heading", { name: "Worker not found" }),
    ).toBeVisible();
  });

  it("is Not found for a Worker the Copy doesn't hold", async () => {
    renderAt(`/team/${lagging}`, data, {
      email: "alice@example.com",
    });

    expect(
      await screen.findByRole("heading", { name: "Worker not found" }),
    ).toBeVisible();
  });

  it("falls to the error boundary when FGA doesn't answer", async () => {
    renderAt(`/team/${sanne.id}`, data, { unavailable: true });

    expect(
      await screen.findByRole("heading", { name: "Error page" }),
    ).toBeVisible();
  });
});

describe("a Worker's tabs in Team", () => {
  /** The Worker's tab bar, once it shows. */
  const tabs = async () =>
    within(await screen.findByRole("navigation", { name: "Worker" }));

  it("opens the Worker's page on the Time off tab, which has its own address keeping Team's query", async () => {
    renderAt(`/team/${sanne.id}?q=s&timeoff`, data, approverOf(sanne.id));

    const timeOffTab = (await tabs()).getByRole("link", { name: "Time off" });
    expect(timeOffTab).toHaveAttribute("aria-current", "page");
    expect(timeOffTab).toHaveAttribute(
      "href",
      `/team/${sanne.id}/time-off?q=s`,
    );
  });

  it("shows the Leave year at the Time off tab's address, switching years under it", async () => {
    renderAt(`/team/${sanne.id}/time-off/2026?q=s`, data, approverOf(sanne.id));

    expect(
      (await tabs()).getByRole("link", { name: "Time off" }),
    ).toHaveAttribute("aria-current", "page");
    const years = await screen.findByRole("navigation", {
      name: "Leave years",
    });
    expect(
      within(years).getByRole("link", { name: "Previous Leave year" }),
    ).toHaveAttribute("href", `/team/${sanne.id}/time-off/2025?q=s`);
    expect(
      screen.getByText("Leave year 1 Jan 2026 – 31 Dec 2026"),
    ).toBeVisible();
  });

  it("goes to the Leave year opened Time off is in, under the tab's address", async () => {
    const next = await held(sanne, annual, "2027-06-07", "2027-06-08");

    renderAt(
      `/team/${sanne.id}/time-off?q=s&timeoff=${next.id}`,
      data,
      approverOf(sanne.id),
    );

    await waitFor(() =>
      expect(location()).toBe(
        `/team/${sanne.id}/time-off/2027?q=s&timeoff=${next.id}`,
      ),
    );
  });

  it("is Not found at the tab's address for a Worker the User can't manage", async () => {
    renderAt(`/team/${sanne.id}/time-off`, data, tom);

    expect(
      await screen.findByRole("heading", { name: "Worker not found" }),
    ).toBeVisible();
  });
});

describe("a Worker's year in Team", () => {
  /** The selected Worker's region, once their year shows. */
  const year = async () => {
    const shown = within(
      await screen.findByRole("region", { name: "Selected Worker" }),
    );
    await shown.findByRole("navigation", { name: "Leave years" });
    return shown;
  };
  /** The months the page shows, by their headings. */
  const months = async () =>
    (await year())
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent)
      .filter((text) => /\d{4}$/.test(text ?? ""));
  /** The opened Time off, once it shows in its dialog. */
  const opened = async () =>
    within(
      within(await screen.findByRole("dialog", { name: "Time off" })).getByRole(
        "region",
        { name: "Opened Time off" },
      ),
    );

  it("shows the Worker's Leave year, switching years and keeping Team's query", async () => {
    renderAt(`/team/${sanne.id}?q=s&timeoff`, data, approverOf(sanne.id));

    expect(await months()).toHaveLength(12);
    const shown = await year();
    expect(
      shown.getByText("Leave year 1 Jan 2026 – 31 Dec 2026"),
    ).toBeVisible();
    const years = shown.getByRole("navigation", { name: "Leave years" });
    expect(
      within(years).getByRole("link", { name: "Previous Leave year" }),
    ).toHaveAttribute("href", `/team/${sanne.id}/2025?q=s`);
    expect(
      within(years).getByRole("link", { name: "Next Leave year" }),
    ).toHaveAttribute("href", `/team/${sanne.id}/2027?q=s`);
  });

  it("shows the forecast at the Leave year's end as the Worker sees it", async () => {
    const bikash = worker("Bikash Shrestha");
    renderAt(`/team/${bikash.id}/2026`, data, {
      ...approverOf(bikash.id),
      today: "2026-11-02",
    });

    const strip = within(
      await (await year()).findByRole("region", { name: "Balances" }),
    );
    expect(strip.getByText("On 31 Dec:")).toBeVisible();
    expect(
      strip.getByText("nothing will carry over · 25 days will lapse"),
    ).toBeVisible();
    expect(strip.getByText("as the Policy stands")).toBeVisible();
  });

  it("shows the Worker's Carry-over as the Worker sees it, rows and sentences", async () => {
    // 5 days carried of 7.5 left, to use by 31 Mar 2026; 19 January
    // uses 1 of them.
    const camille = worker("Camille Lefèvre");
    await owner
      .insertInto("carryOvers")
      .values({
        id: "01KZ0000000000000000000CC1",
        workerId: camille.id,
        typeId: annual.id,
        yearFirstDay: "2025-01-01",
        yearLastDay: "2025-12-31",
        anchor: "2026-01-01",
        deficitCarries: false,
        allowance: "25",
        leftOver: "7.5",
        deficit: "0",
      })
      .execute();
    await owner
      .insertInto("carryOverTierParts")
      .values({
        carryOverId: "01KZ0000000000000000000CC1",
        tier: 1,
        cap: "5",
        expiryMonths: 3,
        useBy: "2026-03-31",
        days: "5",
      })
      .execute();
    await owner
      .insertInto("timeOff")
      .values({
        id: "01KZ0000000000000000000CC2",
        workerId: camille.id,
        typeId: annual.id,
        state: "recorded",
        firstDay: "2026-01-19",
        lastDay: "2026-01-19",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    await owner
      .insertInto("timeOffDays")
      .values({
        timeOffId: "01KZ0000000000000000000CC2",
        date: "2026-01-19",
        amount: "1",
        minutes: 480,
      })
      .execute();
    renderAt(`/team/${camille.id}/2026`, data, {
      ...approverOf(camille.id),
      today: "2026-03-24",
    });

    const strip = within(
      await (await year()).findByRole("region", { name: "Balances" }),
    );
    expect(strip.getByText("29 days left")).toBeVisible();
    expect(strip.getByText("Carried from 2025")).toBeVisible();
    expect(strip.getByText("4 of 5 left")).toBeVisible();
    expect(strip.getByText("use by 31 Mar, 8 days to go")).toHaveClass(
      "text-warning-text",
    );
    expect(strip.getByText("This year’s")).toBeVisible();
    expect(strip.getByText("25 of 25 left")).toBeVisible();
    expect(
      strip.getByText(
        "Only an Administrator can extend an expiry or give back lapsed days.",
      ),
    ).toBeVisible();
    fireEvent.click(strip.getByRole("button", { name: /Annual leave/ }));

    expect(
      await screen.findByText(
        "5 days carried over from the Leave year to 31 Dec 2025: 7.5 days were left, and the Policy carried over up to 5 days.",
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        "Carried-over days are used first, until 31 Mar 2026. Time off up to then uses 1 day of them, so 4 days will lapse unless more is taken by then.",
      ),
    ).toBeVisible();
  });

  it("shows the Worker's Balances, each opening to how its Entitlement is made up", async () => {
    renderAt(`/team/${sanne.id}/2026`, data, approverOf(sanne.id));

    const strip = within(
      await (await year()).findByRole("region", { name: "Balances" }),
    );
    expect(strip.queryByText(/Only an Administrator/)).toBeNull();
    expect(strip.getByText("25 days left")).toBeVisible();
    fireEvent.click(strip.getByRole("button", { name: /Annual leave/ }));

    expect(
      await screen.findByText(
        "The Policy gives 25 days of Annual leave a Leave year.",
      ),
    ).toBeVisible();
  });

  it("adds the Worker's Adjustments to their Balances", async () => {
    const adjusted = seededWorkers.find(
      (w) => w.accountId === acme && w.id !== sanne.id,
    )!;
    await createEntitlementsData(
      db,
      { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
      memoryPublisher(),
    ).addAdjustment(
      {
        workerId: adjusted.id,
        typeId: annual.id,
        days: 3,
        reason: "Carried over from last year",
        leaveYear: "this",
      },
      "2026-06-15",
    );
    renderAt(`/team/${adjusted.id}/2026`, data, approverOf(adjusted.id));

    const strip = within(
      await (await year()).findByRole("region", { name: "Balances" }),
    );
    expect(strip.getByText("28 days left")).toBeVisible();
    fireEvent.click(strip.getByRole("button", { name: /Annual leave/ }));

    expect(
      await screen.findByText(
        reading(
          /^Alice added 3 days on \d+ \w+ \d{4}: “Carried over from last year”\.$/,
        ),
      ),
    ).toBeVisible();
  });

  it("says in words of Time off standing after the Worker's Leaving date", async () => {
    const leaving = worker("Nimal Perera");
    await held(leaving, annual, "2026-11-02", "2026-11-03", "approved");
    await owner
      .updateTable("workerCopies")
      .set({ leavingDate: "2026-10-30" })
      .where("id", "=", leaving.id)
      .execute();
    renderAt(`/team/${leaving.id}/2026`, data, approverOf(leaving.id));

    expect(
      within(
        await (
          await year()
        ).findByRole("region", { name: "Outside employment" }),
      ).getByText(
        "Leaving 30 Oct 2026: 2 days of Approved Annual leave fall after it.",
      ),
    ).toBeVisible();
  });

  it("marks the Worker's Legal Entity's Closures and Worked Holidays, not their Account's", async () => {
    // Paid by Recipher B.V., in the Netherlands, through its Monthly.
    const wim = {
      ...elsewhere,
      id: "01KZ0000000000000000000WM1",
      name: "Wim de Vries",
      email: "wimdevries@example.com",
      country: "NL",
      region: "NL-UT",
      accountId: acme,
      payGroupId: "01KJ4M8Z2B3W5Q6R7T8V9PG003",
    } satisfies Insertable<WorkerCopies>;
    await owner.insertInto("workerCopies").values(wim).execute();
    await owner
      .updateTable("legalEntityCopies")
      .set({
        closures: JSON.stringify([{ date: "2026-12-24", name: null }]),
        workedHolidays: JSON.stringify(["2026-05-05"]),
      })
      .where("id", "=", "01KJ4M8Z2B3W5Q6R7T8V9XYZA2")
      .execute();
    await owner
      .updateTable("accountCopies")
      .set({
        closures: JSON.stringify([
          { date: "2026-12-29", name: "Acme shutdown" },
        ]),
      })
      .where("id", "=", acme)
      .execute();

    renderAt(`/team/${wim.id}/2026`, data, approverOf(wim.id));
    await months();

    for (const label of [
      "Tuesday 5 May 2026: Working day, 8 hours: Liberation Day is a Worked Holiday",
      "Thursday 24 December 2026: Closure",
      "Tuesday 29 December 2026: Working day, 8 hours",
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
  });

  it("shows the Worker's Leave and Absence alike", async () => {
    await held(sanne, annual, "2026-11-02", "2026-11-03");
    await held(sanne, sickness, "2026-06-08", "2026-06-08");

    renderAt(`/team/${sanne.id}/2026`, data, approverOf(sanne.id));
    await months();

    expect(
      screen.getByLabelText(
        "Monday 2 November 2026: Working day, 8 hours, Annual leave (Requested)",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(
        "Monday 8 June 2026: Working day, 8 hours, Sickness (Recorded)",
      ),
    ).toBeInTheDocument();
    const key = screen.getByRole("region", { name: "Key" });
    expect(within(key).getByText("Sickness")).toBeVisible();
  });

  it("opens Time off clicked on the calendar, with its History", async () => {
    await held(sanne, sickness, "2026-06-10", "2026-06-11");
    renderAt(`/team/${sanne.id}/2026?q=s`, data, approverOf(sanne.id));
    await months();

    fireEvent.click(
      screen.getByLabelText(
        "Wednesday 10 June 2026: Working day, 8 hours, Sickness (Recorded)",
      ),
    );

    const shown = await opened();
    expect(shown.getByRole("heading", { name: "Sickness" })).toBeVisible();
    expect(shown.getByText("Recorded")).toBeVisible();
    expect(
      within(shown.getByRole("region", { name: "History" })).getByText(
        reading(/^Recorded by Tom Owner, \d+ \w+ \d{4}, \d\d:\d\d$/),
      ),
    ).toBeVisible();
    expect(location()).toMatch(
      new RegExp(`^/team/${sanne.id}/2026\\?q=s&timeoff=\\w+$`),
    );
  });

  it("drops an id the Worker has no Time off with, quietly", async () => {
    const theirs = await held(brightOne, annual, "2026-11-09", "2026-11-09");

    renderAt(
      `/team/${sanne.id}/2026?q=s&timeoff=${theirs.id}`,
      data,
      approverOf(sanne.id, brightOne.id),
    );

    await waitFor(() => expect(location()).toBe(`/team/${sanne.id}/2026?q=s`));
  });

  it("goes to the Leave year the Time off is in, including when the address gives none", async () => {
    const next = await held(sanne, annual, "2027-05-03", "2027-05-04");

    renderAt(
      `/team/${sanne.id}?q=s&timeoff=${next.id}`,
      data,
      approverOf(sanne.id),
    );

    await waitFor(() =>
      expect(location()).toBe(`/team/${sanne.id}/2027?q=s&timeoff=${next.id}`),
    );
    expect((await opened()).getByText(/3 May 2027 – 4 May 2027/)).toBeVisible();
  });

  it("lists the year's Declined and Cancelled Time off, opening it", async () => {
    await held(sanne, annual, "2026-12-14", "2026-12-14", "declined");
    await held(sanne, annual, "2026-12-15", "2026-12-15", "cancelled");
    renderAt(`/team/${sanne.id}/2026`, data, approverOf(sanne.id));

    const list = within(
      await (
        await year()
      ).findByRole("region", {
        name: "Declined and Cancelled",
      }),
    );
    expect(
      list.getByRole("link", { name: /Annual leave, 15 Dec 2026/ }),
    ).toBeVisible();
    fireEvent.click(
      list.getByRole("link", { name: /Annual leave, 14 Dec 2026/ }),
    );

    expect((await (await opened()).findAllByText("Declined"))[0]).toBeVisible();
  });

  it("shows an Archived Worker's existing Time off", async () => {
    const id = "01KZ0000000000000000000TA1";
    await owner
      .insertInto("timeOff")
      .values({
        id,
        workerId: archived.id,
        typeId: annual.id,
        state: "approved",
        firstDay: "2026-03-02",
        lastDay: "2026-03-02",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    await owner
      .insertInto("timeOffDays")
      .values({ timeOffId: id, date: "2026-03-02", amount: "1", minutes: 480 })
      .execute();

    renderAt(
      `/team/${archived.id}/2026?archived`,
      data,
      approverOf(archived.id),
    );
    await months();

    expect(
      screen.getByLabelText(
        "Monday 2 March 2026: Working day, 8 hours, Annual leave (Approved)",
      ),
    ).toBeInTheDocument();
  });

  it("tells an Approver on their own page that it isn't theirs to decide or record, pointing to My time off", async () => {
    renderAt(`/team/${sanne.id}/2026`, data, {
      email: sanne.email,
      grants: {
        ...on(idsOf(acme), approving),
        ...on([sanne.id], [...approving, "owner"]),
      },
    });

    const shown = await year();
    expect(
      shown.getByText(
        /Your requests aren’t yours to decide, and your Leave isn’t yours to record/,
      ),
    ).toBeVisible();
    expect(shown.getByRole("link", { name: "My time off" })).toHaveAttribute(
      "href",
      "/my-time-off/2026",
    );
  });

  it("points an Approver's own opened Time off to My time off", async () => {
    const own = await held(sanne, annual, "2026-12-21", "2026-12-21");
    renderAt(`/team/${sanne.id}/2026?timeoff=${own.id}`, data, {
      email: sanne.email,
      grants: {
        ...on(idsOf(acme), approving),
        ...on([sanne.id], [...approving, "owner"]),
      },
    });

    const shown = await opened();
    expect(shown.getByText(/another Approver decides it/)).toBeVisible();
    expect(shown.getByRole("link", { name: "My time off" })).toHaveAttribute(
      "href",
      `/my-time-off/2026?timeoff=${own.id}`,
    );
  });

  it("opens any Worker's year for an Administrator", async () => {
    renderAt(`/team/${sione.id}/2026`, data, { email: "alice@example.com" });

    expect(await months()).toHaveLength(12);
    expect(
      (await year()).queryByText(/aren’t yours to decide/),
    ).not.toBeInTheDocument();
  });

  it("says nothing of that on another Worker's page", async () => {
    renderAt(`/team/${sanne.id}/2026`, data, approverOf(sanne.id));

    const shown = await year();
    expect(shown.queryByText(/aren’t yours to decide/)).not.toBeInTheDocument();
  });
});

describe("deciding requests", () => {
  const lotte = worker("Lotte Peeters");
  const sofia = worker("Sofía Morales");
  const neema = worker("Neema Mushi");
  const anna = worker("Anna Molisa");
  const paolo = worker("Paolo Reyes");
  /**
   * Five of Cobalt Facilities' Workers, so they show on one page: the
   * Account's other nine are those parental leave is seen with.
   */
  const fiveOfCobalt = [lotte, sofia, neema, anna, paolo].map(({ id }) => id);
  /** An Approver of those five. */
  const cobaltApprover = approverOf(...fiveOfCobalt);
  /** Anna, an Approver of Cobalt who is its Worker too: not her own decider. */
  const annaApprover = {
    email: anna.email,
    grants: {
      ...on(
        fiveOfCobalt.filter((id) => id !== anna.id),
        approving,
      ),
      ...on([anna.id], ["can_view", "can_manage_time", "owner"]),
    },
  };
  /** The selected Worker's region, once it shows. */
  const page = async () =>
    within(await screen.findByRole("region", { name: "Selected Worker" }));
  /** The cards of requests to decide, once they show. */
  const cards = async () =>
    within(
      await (await page()).findByRole("region", { name: "To decide" }),
    ).getAllByRole("article");

  let lotteFirst: { id: string };
  let lotteShort: { id: string };

  beforeAll(async () => {
    // Lotte asks for Mon 24 – Wed 26 August, and 30 days she hasn't got.
    lotteFirst = await held(lotte, annual, "2026-08-24", "2026-08-26");
    lotteShort = await held(lotte, annual, "2026-09-28", "2026-11-06");
    // Sofía is off on the 25th and 26th, Neema asks for the 26th.
    await held(sofia, annual, "2026-08-25", "2026-08-26", "approved");
    await held(neema, sickness, "2026-08-26", "2026-08-26");
    // Anna, the Approver, asks for some of her own.
    await held(anna, annual, "2026-10-05", "2026-10-05");
    // Four more of Cobalt's fourteen are off on the 26th, so half of it is.
    for (const name of [
      "Daniel Okafor",
      "Emily Carter",
      "Erik Lindqvist",
      "Jonas Weber",
    ]) {
      await held(worker(name), annual, "2026-08-26", "2026-08-26", "approved");
    }
  });

  it("says how many each Worker has to decide, and how many in all, but not the User's own", async () => {
    renderAt("/team", data, annaApprover);

    expect(
      within(await row(lotte.name)).getByText("2 to decide"),
    ).toBeVisible();
    expect(
      within(await row(sofia.name)).queryByText(/to decide/),
    ).not.toBeInTheDocument();
    expect(
      within(await row(anna.name)).queryByText(/to decide/),
    ).not.toBeInTheDocument();
    expect(
      await filterSwitch("Only with something to decide (2)"),
    ).not.toBeChecked();
  });

  it("works the queue out across every Worker, not the page shown", async () => {
    renderAt(`/team?q=${encodeURIComponent(paolo.name)}`, data, cobaltApprover);

    expect(
      await filterSwitch("Only with something to decide (3)"),
    ).toBeVisible();
  });

  it("narrows to the queue kept while moving between Workers", async () => {
    renderAt("/team", data, cobaltApprover);

    fireEvent.click(await filterSwitch(/Only with something to decide/));

    await waitFor(() => expect(location()).toBe("/team?decide"));
    expect(await groups()).toEqual([
      ["Cobalt Facilities", [anna.name, lotte.name]],
    ]);
    expect(await row(lotte.name)).toHaveAttribute(
      "href",
      `/team/${lotte.id}?decide`,
    );
    expect(await filterSwitch(/Only with something to decide/)).toBeChecked();
  });

  it("shows each Requested request as a card leading with what's asked, then what approving agrees to and what's left before and after", async () => {
    renderAt(`/team/${lotte.id}/2026`, data, cobaltApprover);

    const [first, short] = await cards();
    expect(first).toHaveTextContent(
      /^Annual leaveAsks for 3 days, 24 Aug 2026 – 26 Aug 2026/,
    );
    // 25 less her 30 other days awaiting a decision, then her 3 too.
    expect(agreesTo(first!)).toHaveTextContent(
      /^1 thing approving it agrees toThat’s 3 days more Annual leave than is left\.Left: 5 days over → 8 days over$/,
    );
    expect(short).toHaveTextContent("Asks for 30 days,");
    expect(agreesTo(short!)).toHaveTextContent(
      /^1 thing approving it agrees toThat’s 8 days more Annual leave than is left\.Left: 22 days → 8 days over$/,
    );
  });

  it("asks an Approver to agree to days outside the Worker's employment", async () => {
    const leaving = worker("Ashley Nguyen");
    await held(leaving, annual, "2026-11-02", "2026-11-03");
    await owner
      .updateTable("workerCopies")
      .set({ leavingDate: "2026-11-02" })
      .where("id", "=", leaving.id)
      .execute();
    renderAt(`/team/${leaving.id}/2026`, data, approverOf(leaving.id));

    const [card] = await cards();
    expect(agreesTo(card!)).toHaveTextContent(
      /^1 thing approving it agrees toLeaving 2 Nov 2026: 1 day of Requested Annual leave falls after it\./,
    );
  });

  it("still says approving days beyond what's earned is the agreement to take them early", async () => {
    const earned = await policies.addType({
      name: "Earned leave",
      family: "leave",
    });
    if (!earned.ok) throw new Error("Earned leave was refused");
    const { id: defaultId } = await policies.defaultPolicy();
    // One a month: 6 earned by the end of June, and 10 asked for in July.
    await policies.setPolicyType(
      defaultId,
      earned.value.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 12,
          carryOver: noCarryOver,
          accrual: "monthly",
        },
      },
      setUpDay,
    );
    const early = worker("Marcus Johnson");
    await held(early, earned.value, "2026-07-06", "2026-07-17");
    renderAt(`/team/${early.id}/2026`, data, approverOf(early.id));

    const [card] = await cards();
    expect(agreesTo(card!)).toHaveTextContent(
      /^1 thing approving it agrees toThat’s 4 days more Earned leave than will have been earned by 17 Jul\. · approving it is the agreement to take it earlyLeft: 12 days → 2 days$/,
    );
  });

  it("says a request of a Type that doesn't count is within what they have", async () => {
    const jury = await policies.addType({ name: "Jury duty", family: "leave" });
    if (!jury.ok) throw new Error("Jury duty was refused");
    const { id: defaultId } = await policies.defaultPolicy();
    await policies.setPolicyType(
      defaultId,
      jury.value.id,
      {
        approval: true,
        backdating: "none",
        counting: doesNotCount,
      },
      setUpDay,
    );
    const sworn = worker("Marcus Johnson");
    await held(sworn, jury.value, "2026-09-08", "2026-09-08");
    renderAt(`/team/${sworn.id}/2026`, data, approverOf(sworn.id));

    const card = (await cards()).at(-1);
    expect(agreesTo(card!)).toHaveTextContent(
      /^Within what they haveJury duty doesn’t count against an Entitlement\.$/,
    );
  });

  it("says what a leaving Worker's request leaves of their pro-rated Balance", async () => {
    // Kenji leaves on 31 March 2027: 90 of 2027's 365 days of 25 is 6.5.
    const kenji = worker("Kenji Watanabe");
    await held(kenji, annual, "2027-02-15", "2027-02-16");
    renderAt(`/team/${kenji.id}/2027`, data, approverOf(kenji.id));

    const [card] = await cards();
    expect(agreesTo(card!)).toHaveTextContent(
      /^Within what they haveLeft: 6.5 days → 4.5 days$/,
    );
  });

  it("says who else of the Account is off then, Requested included, tinted at half the Account", async () => {
    renderAt(`/team/${lotte.id}/2026`, data, cobaltApprover);

    const [first] = await cards();
    const clash = within(first!).getByText(
      "With this, 7 of Cobalt Facilities’s 14 are off on Wed 26 Aug.",
    );
    expect(clash).toBeVisible();
    expect(clash).toHaveClass("text-warning-text");
    expect(
      within(first!).getByText(
        `${sofia.name}: Annual leave (Approved), 2 days in common`,
      ),
    ).toBeVisible();
    expect(
      within(first!).getByText(
        `${neema.name}: Sickness (Recorded), 1 day in common`,
      ),
    ).toBeVisible();
    const [, short] = await cards();
    // Anna's own request, still awaiting a decision, falls inside it.
    const shortClash = within(short!).getByText(
      "With this, 2 of Cobalt Facilities’s 14 are off on Mon 5 Oct.",
    );
    expect(shortClash).not.toHaveClass("text-warning-text");
    expect(
      within(short!).getByText(
        `${anna.name}: Annual leave (Requested), 1 day in common`,
      ),
    ).toBeVisible();
  });

  it("approves a request on its card, which then leaves the queue", async () => {
    const asked = await held(paolo, annual, "2026-07-06", "2026-07-06");
    renderAt(`/team/${paolo.id}/2026`, data, cobaltApprover);

    const [card] = await cards();
    fireEvent.click(within(card!).getByRole("button", { name: "Approve" }));
    await cardGone(card!);
    expect(await findToast("status")).toHaveTextContent(
      `Approved ${paolo.name}’s Annual leave`,
    );

    expect(
      await screen.findByLabelText(
        "Monday 6 July 2026: Working day, 8 hours, Annual leave (Approved)",
      ),
    ).toBeInTheDocument();
    expect(
      (await page()).queryByRole("region", { name: "To decide" }),
    ).not.toBeInTheDocument();
    const decided = await timeOff.ownTimeOff(paolo.id, asked.id, "2026-06-15");
    expect(decided?.history[0]).toMatchObject({
      after: { state: "approved" },
    });
    expect(decided?.history[0]?.reason).toBeUndefined();
  });

  it("declines a request with an optional reason, shown in its History", async () => {
    await held(paolo, annual, "2026-07-13", "2026-07-13");
    renderAt(`/team/${paolo.id}/2026`, data, cobaltApprover);

    const [card] = await cards();
    fireEvent.click(within(card!).getByRole("button", { name: "Decline" }));
    fireEvent.change(
      within(card!).getByRole("textbox", {
        name: `Why, for ${paolo.name} to read`,
      }),
      { target: { value: "We're short that week" } },
    );
    fireEvent.click(within(card!).getByRole("button", { name: "Decline it" }));
    await cardGone(card!);

    const list = within(
      await (
        await page()
      ).findByRole("region", { name: "Declined and Cancelled" }),
    );
    fireEvent.click(
      await list.findByRole("link", { name: /Annual leave, 13 Jul 2026/ }),
    );
    await dialogOpened();
    const opened = within(
      await screen.findByRole("region", { name: "Opened Time off" }),
    );
    expect(opened.getByText(/^Declined by Tom Owner/)).toBeVisible();
    expect(opened.getByText("“We're short that week”")).toBeVisible();
    expect(await findToast("status")).toHaveTextContent(
      `Declined ${paolo.name}’s Annual leave`,
    );
  });

  it.each<[string, string, string, [string, string], string]>([
    [
      "approve",
      "on its card",
      "",
      ["2026-07-20", "2026-07-22"],
      "20 Jul 2026 – 22 Jul 2026",
    ],
    [
      "decline",
      "in its dialog",
      "?timeoff=",
      ["2026-07-27", "2026-07-29"],
      "27 Jul 2026 – 29 Jul 2026",
    ],
  ])(
    "doesn't %s a request edited since the page loaded %s, says so and shows it as it now stands",
    async (decision, _, opening, [firstDay, lastDay], dates) => {
      const asked = await held(paolo, annual, firstDay, addDays(lastDay, -1));
      renderAt(
        `/team/${paolo.id}/2026${opening && opening + asked.id}`,
        data,
        cobaltApprover,
      );
      const shownIn = async () =>
        opening
          ? await screen.findByRole("region", { name: "Opened Time off" })
          : (await cards())[0]!;
      const before = within(await shownIn());
      const approve = await before.findByRole("button", { name: "Approve" });
      // Paolo asks for a day more while the page is open.
      const edited = await timeOff.changeOwnTimeOff(
        {
          id: asked.id,
          workerId: paolo.id,
          firstDay,
          lastDay,
          startsAfternoon: false,
          endsMorning: false,
        },
        "2026-06-15",
      );
      if (!edited.ok) throw new Error(edited.failure);
      if (decision === "approve") fireEvent.click(approve);
      else {
        fireEvent.click(before.getByRole("button", { name: "Decline" }));
        fireEvent.click(before.getByRole("button", { name: "Decline it" }));
      }

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Its dates or days have changed since you opened it. Check it and decide again.",
      );
      const now = await shownIn();
      expect(now).toHaveTextContent(dates);
      expect(now).toHaveTextContent("3 days");
      // Seen now, it's theirs to decide.
      fireEvent.click(
        within(now).getByRole("button", {
          name: decision === "approve" ? "Approve" : "Decline it",
        }),
      );
      await waitFor(async () =>
        expect(
          (await timeOff.ownTimeOff(paolo.id, asked.id, "2026-06-15"))?.timeOff
            .state,
        ).toBe(decision === "approve" ? "approved" : "declined"),
      );
    },
  );

  it("decides a request whose dates have passed", async () => {
    await held(paolo, annual, "2026-06-22", "2026-06-22");
    renderAt(`/team/${paolo.id}/2026`, data, {
      ...cobaltApprover,
      today: "2026-07-01",
    });

    const [card] = await cards();
    fireEvent.click(within(card!).getByRole("button", { name: "Approve" }));
    await cardGone(card!);

    expect(
      await screen.findByLabelText(
        "Monday 22 June 2026: Working day, 8 hours, Annual leave (Approved)",
      ),
    ).toBeInTheDocument();
  });

  it("says on an Approver's own card that another Approver decides it", async () => {
    renderAt(`/team/${anna.id}/2026`, data, annaApprover);

    const [card] = await cards();
    expect(
      within(card!).getByText(/It’s yours, so another Approver decides it/),
    ).toBeVisible();
    expect(
      within(card!).queryByRole("button", { name: "Approve" }),
    ).not.toBeInTheDocument();
  });

  it("refuses a decision on their own from an Approver", async () => {
    const own = await timeOff.standingTimeOff(
      anna.id,
      "2026-10-05",
      "2026-10-05",
    );
    const body = new URLSearchParams({
      intent: "decide-time-off",
      id: own[0]!.id,
      decision: "approved",
    });

    await expect(
      teamWorkerAction({
        request: new Request(`http://time.test/team/${anna.id}`, {
          method: "POST",
          body,
        }),
        params: { workerId: anna.id },
        context: contextOf(data, { policies, timeOff, ...annaApprover }),
      } as unknown as Parameters<typeof teamWorkerAction>[0]),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect(
      (await timeOff.ownTimeOff(anna.id, own[0]!.id, "2026-06-15"))?.timeOff
        .state,
    ).toBe("requested");
  });

  /** An Administrator, whom no step names. */
  const administrator = {
    email: "admin@example.com",
    grants: {
      ...administratorGrants(),
      ...on(fiveOfCobalt, [
        "can_view",
        "can_manage_time",
        "can_decide_time",
        "can_override_approval",
      ]),
    },
  };

  it("has an Administrator override the step, with a reason its Worker reads, on its card", async () => {
    const asked = await held(paolo, annual, "2026-08-10", "2026-08-10");
    renderAt(`/team/${paolo.id}/2026`, data, administrator);

    const card = within((await cards())[0]!);
    expect(
      card.getByText(
        "Only a Workforce manager, an HR manager, the Account Owner or the HR team can decide this Approval step.",
      ),
    ).toBeVisible();
    expect(card.queryByRole("button", { name: "Approve" })).toBeNull();
    fireEvent.click(
      card.getByRole("button", { name: "Override the Approval step…" }),
    );
    expect(
      card.getByText(
        "Paolo Reyes will read it, as will everyone who sees the Time off.",
      ),
    ).toBeVisible();
    fireEvent.click(card.getByRole("button", { name: "Approve it" }));
    expect(await card.findByRole("alert")).toHaveTextContent("Give a reason.");

    fireEvent.change(card.getByRole("textbox", { name: "Reason" }), {
      target: { value: "Nobody is in to decide it" },
    });
    fireEvent.click(card.getByRole("button", { name: "Approve it" }));

    await waitFor(async () =>
      expect(
        (await timeOff.ownTimeOff(paolo.id, asked.id, "2026-06-15"))
          ?.history[0],
      ).toMatchObject({
        after: { state: "approved" },
        reason: "Nobody is in to decide it",
      }),
    );
  });

  it("overrides none of several decided at once", async () => {
    const asked = await held(paolo, annual, "2026-08-17", "2026-08-17");
    const { shown } = (await timeOff.ownTimeOff(
      paolo.id,
      asked.id,
      "2026-06-15",
    ))!;
    const decided = await teamWorkerAction({
      request: new Request(`http://time.test/team/${paolo.id}`, {
        method: "POST",
        body: new URLSearchParams({
          intent: "decide-time-offs",
          ids: asked.id,
          shown,
          decision: "decline",
          reason: "Too many away",
        }),
      }),
      params: { workerId: paolo.id },
      context: contextOf(data, { policies, timeOff, ...administrator }),
    } as unknown as Parameters<typeof teamWorkerAction>[0]);

    expect(decided).toMatchObject({
      undecided: [
        "Annual leave, 17 Aug 2026 wasn’t decided. Only a Workforce manager, an HR manager, the Account Owner or the HR team can decide this Approval step.",
      ],
    });
  });

  it("has an Administrator who is a Workforce manager too decide without a reason", async () => {
    const asked = await held(paolo, annual, "2026-08-11", "2026-08-11");
    renderAt(`/team/${paolo.id}/2026?timeoff=${asked.id}`, data, {
      ...administrator,
      grants: {
        ...administrator.grants,
        ...on(fiveOfCobalt, [...approving, "can_override_approval"]),
      },
    });

    const opened = within(
      await screen.findByRole("region", { name: "Opened Time off" }),
    );
    expect(
      opened.queryByRole("button", { name: "Override the Approval step…" }),
    ).toBeNull();
    fireEvent.click(opened.getByRole("button", { name: "Approve" }));
    const history = within(opened.getByRole("region", { name: "History" }));
    expect(await history.findByText(/^Approved by Tom Owner/)).toBeVisible();
  });

  describe("of an Account with two steps", () => {
    const cobalt = lotte.accountId!;
    beforeAll(() =>
      setApprovalWorkflow(owner, cobalt, [
        { approvers: [{ kind: "workforce_manager" }] },
        { approvers: [{ kind: "hr_manager" }] },
      ]),
    );
    afterAll(() => setApprovalWorkflow(owner, cobalt, null));
    const hrManager = {
      email: "hr@example.com",
      grants: on(fiveOfCobalt, [
        "can_view",
        "can_manage_time",
        "can_decide_time",
        "can_approve_as_hr_manager",
      ]),
    };

    it("moves it on to the next step's approvers, saying whom it waits for", async () => {
      await held(paolo, annual, "2026-08-12", "2026-08-12");
      renderAt(`/team/${paolo.id}/2026`, data, cobaltApprover);

      const card = within((await cards())[0]!);
      fireEvent.click(card.getByRole("button", { name: "Approve" }));

      expect(
        await card.findByText(
          "Only an HR manager can decide this Approval step.",
        ),
      ).toBeVisible();
      expect(card.queryByRole("button", { name: "Approve" })).toBeNull();
    });

    /** Opens the form to record a day of Annual leave for Paolo. */
    const recordingOn = async (label: string) => {
      const day = await screen.findByLabelText(new RegExp(`^${label}:`));
      fireEvent.click(day);
      fireEvent.click(screen.getByLabelText(new RegExp(`^${label}:`)));
      const form = within(
        await screen.findByRole("form", { name: "Time off" }),
      );
      await chooseOption(form, "Type", /^Annual leave \(in /);
      return form;
    };

    it("says what recording does before it's saved, then leaves it waiting for the next step", async () => {
      renderAt(`/team/${paolo.id}/2026`, data, cobaltApprover);
      const form = await recordingOn("Tuesday 18 August 2026");
      const steps = within(form.getByRole("list", { name: "Who approves it" }));
      expect(
        steps.getAllByRole("listitem").map(({ textContent }) => textContent),
      ).toEqual([
        "1A Workforce managerYou approve it by recording it",
        "2An HR managerWaiting",
      ]);
      expect(
        form.getByText(
          "Recording it approves Approval step 1. It then waits for an HR manager.",
        ),
      ).toBeVisible();
      expect(form.queryByRole("textbox")).toBeNull();
      fireEvent.click(form.getByRole("button", { name: "Record Leave" }));
      await dialogClosed();
      expect(
        await screen.findByLabelText(
          "Tuesday 18 August 2026: Working day, 8 hours, Annual leave (Requested)",
        ),
      ).toBeInTheDocument();
    });

    it("says recording leaves it waiting at a first step that names others", async () => {
      renderAt(`/team/${paolo.id}/2026`, data, hrManager);
      const form = await recordingOn("Wednesday 19 August 2026");
      expect(
        form.getByText(
          "You can’t approve the first Approval step, so it waits for a Workforce manager.",
        ),
      ).toBeVisible();
    });

    it("asks an Administrator why they override the first step, recording it", async () => {
      renderAt(`/team/${paolo.id}/2026`, data, {
        email: "alice@example.com",
      });
      const form = await recordingOn("Thursday 20 August 2026");
      expect(
        form.getByText(
          "Recording it overrides Approval step 1. It then waits for an HR manager.",
        ),
      ).toBeVisible();
      fireEvent.click(form.getByRole("button", { name: "Record Leave" }));
      expect(await form.findByText("Give a reason.")).toBeVisible();
      fireEvent.change(
        form.getByLabelText("Why you’re overriding Approval step 1"),
        {
          target: { value: "Their manager is away" },
        },
      );
      fireEvent.click(form.getByRole("button", { name: "Record Leave" }));
      await dialogClosed();
      expect(
        await screen.findByLabelText(
          "Thursday 20 August 2026: Working day, 8 hours, Annual leave (Requested)",
        ),
      ).toBeInTheDocument();
    });

    it("refuses more days of what's Approved, and offers to record them on their own", async () => {
      const leave = await held(
        paolo,
        annual,
        "2026-08-25",
        "2026-08-26",
        "approved",
      );
      // As if both steps had been passed.
      await owner
        .updateTable("timeOff")
        .set({
          approvalSteps: JSON.stringify([
            { approvers: [{ kind: "workforce_manager" }] },
            { approvers: [{ kind: "hr_manager" }] },
          ]),
        })
        .where("id", "=", leave.id)
        .execute();
      renderAt(
        `/team/${paolo.id}/2026?timeoff=${leave.id}`,
        data,
        cobaltApprover,
      );
      const opened = within(
        await screen.findByRole("region", { name: "Opened Time off" }),
      );
      fireEvent.click(opened.getByRole("button", { name: "Correct dates" }));
      const correcting = within(
        await screen.findByRole("form", { name: "Change dates" }),
      );
      fireEvent.click(correcting.getByLabelText("Last day"));
      const grid = await screen.findByRole("grid");
      fireEvent.click(within(grid).getByRole("button", { name: / 27 / }));

      expect(await correcting.findByRole("alert")).toHaveTextContent(
        /^These days are already Approved, and more need every Approval step again\./,
      );
      expect(correcting.getByRole("button", { name: "Save" })).toBeDisabled();
      fireEvent.click(
        correcting.getByRole("button", { name: "Record the extra days" }),
      );
      const form = within(
        await screen.findByRole("form", { name: "Time off" }),
      );
      expect(form.getByRole("combobox", { name: "Type" })).toHaveTextContent(
        "Annual leave",
      );
      expect(form.getByLabelText("First day")).toHaveTextContent("27");
      expect(form.getByLabelText("Last day")).toHaveTextContent("27");
      expect(
        form.getByText(
          /^Recording it approves Approval step 1\. It then waits/,
        ),
      ).toBeVisible();

      // The server says so too, whatever the page allowed.
      expect(
        await teamWorkerAction({
          request: new Request(`http://time.test/team/${paolo.id}`, {
            method: "POST",
            body: new URLSearchParams({
              intent: "change-time-off",
              id: leave.id,
              firstDay: "2026-08-25",
              lastDay: "2026-08-27",
            }),
          }),
          params: { workerId: paolo.id },
          context: contextOf(data, { policies, timeOff, ...cobaltApprover }),
        } as unknown as Parameters<typeof teamWorkerAction>[0]),
      ).toMatchObject({
        data: {
          errors: { form: expect.stringMatching(/^These days are already/) },
        },
      });
    });

    it("refuses one whose step was passed since the page loaded, saying by whom, and whom it waits for", async () => {
      const asked = await held(paolo, annual, "2026-08-13", "2026-08-13");
      renderAt(`/team/${paolo.id}/2026?timeoff=${asked.id}`, data, {
        ...cobaltApprover,
      });
      const opened = within(
        await screen.findByRole("region", { name: "Opened Time off" }),
      );
      const approve = opened.getByRole("button", { name: "Approve" });
      const priya = createTimeOffData(
        db,
        { id: "auth0|priya", name: "Priya", email: "priya@example.com" },
        memoryPublisher(),
      );
      await decideAsShown(
        priya,
        { id: asked.id, workerId: paolo.id, decision: "approved" },
        "2026-06-15",
      );
      fireEvent.click(approve);

      expect(await opened.findByRole("alert")).toHaveTextContent(
        "Priya approved it meanwhile. It now waits for an HR manager.",
      );
      expect(
        await opened.findByText(
          "Only an HR manager can decide this Approval step.",
        ),
      ).toBeVisible();
    });

    it("shows an HR manager the requests at theirs, and approves none for others", async () => {
      const asked = await held(paolo, annual, "2026-08-14", "2026-08-14");
      renderAt(`/team/${paolo.id}/2026?timeoff=${asked.id}`, data, hrManager);
      expect(
        within(
          await screen.findByRole("region", { name: "Opened Time off" }),
        ).getByText("Only a Workforce manager can decide this Approval step."),
      ).toBeVisible();
    });
  });

  it("opens a request from its address in a dialog, with Approve and Decline", async () => {
    renderAt(
      `/team/${lotte.id}/2026?timeoff=${lotteFirst.id}`,
      data,
      cobaltApprover,
    );

    const dialog = await screen.findByRole("dialog", { name: "Time off" });
    const opened = within(
      within(dialog).getByRole("region", { name: "Opened Time off" }),
    );
    expect(opened.getByRole("button", { name: "Approve" })).toBeVisible();
    expect(opened.getByRole("button", { name: "Decline" })).toBeVisible();
    expect(lotteShort).toBeTruthy();
  });
});

describe("deciding and recording with carried days", () => {
  // 5 days carried into 2026, to use by 31 March: Thomas asks for 9 and
  // 10 March, which use 2 of them, and 13 and 14 April, which can't.
  const thomas = worker("Thomas Dubois");
  const today = "2026-02-09";
  /** The selected Worker's region, once its calendar shows. */
  const page = async () => {
    const shown = within(
      await screen.findByRole("region", { name: "Selected Worker" }),
    );
    await shown.findAllByRole("heading", { name: /\w+ 2026$/ });
    return shown;
  };
  /** The cards of requests to decide, once they show. */
  const cards = async () =>
    within(
      await (await page()).findByRole("region", { name: "To decide" }),
    ).getAllByRole("article");

  /** Adds Thomas's Requested Annual leave on `dates`, as `id`. */
  async function requested(id: string, dates: string[]) {
    await owner
      .insertInto("timeOff")
      .values({
        id,
        workerId: thomas.id,
        typeId: annual.id,
        state: "requested",
        firstDay: dates[0]!,
        lastDay: dates.at(-1)!,
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    await owner
      .insertInto("timeOffDays")
      .values(
        dates.map((date) => ({
          timeOffId: id,
          date,
          amount: "1",
          minutes: 480,
        })),
      )
      .execute();
  }

  beforeAll(async () => {
    await owner
      .insertInto("carryOvers")
      .values({
        id: "01KZ0000000000000000000TD1",
        workerId: thomas.id,
        typeId: annual.id,
        yearFirstDay: "2025-01-01",
        yearLastDay: "2025-12-31",
        anchor: "2026-01-01",
        deficitCarries: false,
        allowance: "25",
        leftOver: "5",
        deficit: "0",
      })
      .execute();
    await owner
      .insertInto("carryOverTierParts")
      .values({
        carryOverId: "01KZ0000000000000000000TD1",
        tier: 1,
        cap: "5",
        expiryMonths: 3,
        useBy: "2026-03-31",
        days: "5",
      })
      .execute();
    await requested("01KZ0000000000000000000TD2", ["2026-03-09", "2026-03-10"]);
    await requested("01KZ0000000000000000000TD3", ["2026-04-13", "2026-04-14"]);
  });

  it("says on a request's card when it uses carried days that would otherwise lapse, and only then", async () => {
    renderAt(`/team/${thomas.id}/2026`, data, {
      ...approverOf(thomas.id),
      today,
    });

    const [march, april] = await cards();
    expect(
      within(march!).getByText(
        "Uses 2 days carried from 2025, which lapse after 31 Mar 2026.",
      ),
    ).toBeVisible();
    expect(within(march!).queryByText(/from carried over/)).toBeNull();
    expect(within(april!).queryByText(/carried over/)).toBeNull();
  });

  it("says nothing of carried days on a card once they've expired", async () => {
    renderAt(`/team/${thomas.id}/2026`, data, {
      ...approverOf(thomas.id),
      today: "2026-05-12",
    });

    for (const card of await cards()) {
      expect(within(card).queryByText(/carried over/)).toBeNull();
    }
  });

  it("says what each pot goes from and to when recording, as the Worker's form does", async () => {
    renderAt(`/team/${thomas.id}/2026`, data, {
      ...approverOf(thomas.id),
      today,
    });
    await page();

    fireEvent.click(screen.getByLabelText(/^Monday 16 March 2026:/));
    fireEvent.click(screen.getByLabelText(/^Tuesday 17 March 2026:/));
    const form = within(await screen.findByRole("form", { name: "Time off" }));
    await chooseOption(form, "Type", /^Annual leave \(in /);
    const counts = form.getByRole("region", { name: "What it counts" });
    expect(counts).toHaveTextContent(
      "2 carried from 2025 (use by 31 Mar): 3 → 1 left",
    );
    expect(counts).toHaveTextContent("0 from this year’s: 23 → 23 left");
    expect(counts).toHaveTextContent(
      "1 day carried from 2025 will lapse after 31 Mar 2026.",
    );
  });
});

describe("the old Worker addresses", () => {
  it("/workers goes to Team, keeping the query", async () => {
    renderAt("/workers?q=ann&archived", data, tom);

    await waitFor(() => expect(location()).toBe("/team?q=ann&archived"));
  });

  it("/workers/:id goes to the Worker's page in Team", async () => {
    renderAt(`/workers/${sanne.id}`, data, approverOf(sanne.id));

    await waitFor(() => expect(location()).toBe(`/team/${sanne.id}`));
  });

  it("/workers/:id goes to My time off for the User's own Worker", async () => {
    renderAt(`/workers/${sanne.id}`, data, {
      email: sanne.email,
      grants: {
        ...on(idsOf(acme), approving),
        ...on([sanne.id], [...approving, "owner"]),
      },
    });

    await waitFor(() => expect(location()).toBe("/my-time-off"));
  });
});

describe("who's off", () => {
  // Monday 15 June 2026 is today.
  const kenji = worker("Kenji Watanabe");
  const nimal = worker("Nimal Perera");
  const esther = worker("Esther Maetala");
  const catalina = worker("Catalina Muñoz");
  /** An Approver of both Acme Construction and Brightside Homes. */
  const ofBoth = approverOf(...idsOf(acme), ...idsOf(brightside));

  beforeAll(async () => {
    // Brightside's: Kenji's Approved Leave today and tomorrow, Nimal's
    // request today, Esther's next Tuesday; Acme's: Catalina's Sickness.
    await held(kenji, annual, "2026-06-15", "2026-06-16", "approved");
    await held(nimal, annual, "2026-06-15", "2026-06-15");
    await held(esther, annual, "2026-06-23", "2026-06-23");
    await held(catalina, sickness, "2026-06-15", "2026-06-15");
  });

  /** Who's off beside the list, once it shows. */
  const weeks = async () =>
    within(
      within(
        await screen.findByRole("region", { name: "Selected Worker" }),
      ).getByRole("region", { name: "Who’s off" }),
    );
  /** The Workers off on the day headed `day`, by their links' names. */
  const offOn = async (day: string) =>
    within((await weeks()).getByRole("list", { name: day }))
      .getAllByRole("link")
      .map((link) => link.getAttribute("aria-label"));

  it("marks a Worker off today for Approved or Recorded Time off, not Requested", async () => {
    renderAt("/team", data, tom);

    expect(within(await row(kenji.name)).getByText(/^Off today/)).toBeVisible();
    expect(
      within(await row(kenji.name)).getByText("Off today · Annual leave"),
    ).toBeVisible();
    expect(
      within(await row(nimal.name)).queryByText(/^Off today/),
    ).not.toBeInTheDocument();
    expect(
      within(await row(esther.name)).queryByText(/^Off today/),
    ).not.toBeInTheDocument();
  });

  it("shows an Approver of one Account last week to the week after next, day by day, Requested told apart", async () => {
    renderAt("/team?q=s", data, tom);

    const shown = await weeks();
    expect(
      shown.getAllByRole("heading", { level: 3 }).map((h) => h.textContent),
    ).toEqual(["Last week", "This week", "Next week", "The week after next"]);
    expect(await offOn("Mon 15 Jun")).toEqual([
      `${kenji.name}: Annual leave (Approved)`,
      `${nimal.name}: Annual leave (Requested)`,
    ]);
    expect(await offOn("Tue 16 Jun")).toEqual([
      `${kenji.name}: Annual leave (Approved)`,
    ]);
    expect(await offOn("Tue 23 Jun")).toEqual([
      `${esther.name}: Annual leave (Requested)`,
    ]);
    expect(shown.queryByRole("list", { name: "Fri 26 Jun" })).toBeNull();
    expect(
      shown.getByRole("heading", { name: "Fri 26 Jun" }).nextSibling,
    ).toHaveTextContent("Nobody off");
    expect(
      within(shown.getByRole("list", { name: "Mon 15 Jun" })).getByRole(
        "link",
        { name: `${kenji.name}: Annual leave (Approved)` },
      ),
    ).toHaveAttribute("href", `/team/${kenji.id}?q=s`);
  });

  it("opens the Worker named", async () => {
    renderAt("/team", data, tom);

    fireEvent.click(
      (await weeks()).getByRole("link", {
        name: `${esther.name}: Annual leave (Requested)`,
      }),
    );

    await waitFor(() => expect(location()).toBe(`/team/${esther.id}`));
  });

  it("works both out across every Worker of an Approver of several Accounts, not the page shown", async () => {
    renderAt(`/team?q=${encodeURIComponent(kenji.name)}`, data, ofBoth);

    expect(await groups()).toEqual([["Brightside Homes", [kenji.name]]]);
    expect(within(await row(kenji.name)).getByText(/^Off today/)).toBeVisible();
    expect(await offOn("Mon 15 Jun")).toEqual([
      `${catalina.name}: Sickness (Recorded)`,
      `${kenji.name}: Annual leave (Approved)`,
      `${nimal.name}: Annual leave (Requested)`,
    ]);
  });

  it("works both out across every Worker for an Administrator", async () => {
    renderAt("/team?page=6", data, { email: "alice@example.com" });

    expect(await offOn("Mon 15 Jun")).toEqual([
      `${catalina.name}: Sickness (Recorded)`,
      `${kenji.name}: Annual leave (Approved)`,
      `${nimal.name}: Annual leave (Requested)`,
    ]);
    expect(await offOn("Tue 23 Jun")).toEqual([
      `${esther.name}: Annual leave (Requested)`,
    ]);
  });

  it("marks an Approver's and an Administrator's Workers of any Account off today", async () => {
    renderAt("/team", data, ofBoth);
    expect(
      within(await row(catalina.name)).getByText(/^Off today/),
    ).toBeVisible();

    cleanup();
    renderAt("/team", data, { email: "alice@example.com" });

    expect(
      within(await row(catalina.name)).getByText(/^Off today/),
    ).toBeVisible();
  });

  it("says what each is off for, a Half day and a request in words", async () => {
    const half = await timeOff.addTimeOff(
      {
        workerId: esther.id,
        typeId: annual.id,
        firstDay: "2026-06-25",
        lastDay: "2026-06-25",
        startsAfternoon: true,
        endsMorning: false,
      },
      "2026-06-15",
    );
    if (!half.ok) throw new Error(`Refused: ${JSON.stringify(half)}`);
    renderAt("/team", data, tom);

    const day = (await weeks()).getByRole("list", { name: "Thu 25 Jun" });
    expect(
      within(day).getByText("Annual leave · Half day, afternoon · Requested"),
    ).toBeVisible();
    await owner
      .updateTable("timeOff")
      .set({ state: "cancelled" })
      .where("id", "=", half.value.id)
      .execute();
  });

  it("marks today as every calendar does", async () => {
    renderAt("/team", data, tom);

    const today = (await weeks()).getByText("Mon 15 Jun");
    expect(today).toHaveClass("day-today");
    expect(today.parentElement).toHaveAttribute("aria-current", "date");
    expect((await weeks()).getByText("Tue 16 Jun")).not.toHaveClass(
      "day-today",
    );
  });

  describe("on a phone, in place of the list", () => {
    /** The view as a phone shows it, in the list's own region. */
    const view = async () =>
      within(
        await (await shown()).findByRole("region", { name: /^Who’s off:/ }),
      );
    const headings = (within: Awaited<ReturnType<typeof view>>) =>
      within
        .getAllByRole("heading", { level: 3 })
        .map(({ textContent }) => textContent);

    it("is a choice beside Workers and Requests, counting those off today, hidden from md up", async () => {
      renderAt("/team?q=s", data, tom);

      const choice = await (
        await shown()
      ).findByRole("link", { name: "Who’s off 1" });
      expect(choice).toHaveClass("md:hidden");
      fireEvent.click(choice);

      await waitFor(() => expect(location()).toBe("/team?q=s&list=off"));
      expect(
        (await view()).getByRole("heading", { level: 2 }),
      ).toHaveTextContent("Who’s off: This week");
    });

    it("shows this week from today, then the weeks either side, no further than those loaded", async () => {
      renderAt("/team?list=off", data, { ...tom, today: "2026-06-17" });
      const shown = await view();

      expect(shown.getByText("15–19 Jun 2026")).toBeVisible();
      expect(headings(shown)).toEqual([
        "Wed 17 Jun Nobody off",
        "Thu 18 Jun Nobody off",
        "Fri 19 Jun Nobody off",
        "Mon 15 Jun",
        "Tue 16 Jun",
      ]);
      expect(shown.getByText("Earlier this week")).toBeVisible();

      const next = shown.getByRole("button", { name: "Next week" });
      fireEvent.click(next);
      expect(shown.getByText("22–26 Jun 2026")).toBeVisible();
      expect(headings(shown)[0]).toBe("Mon 22 Jun Nobody off");
      expect(shown.queryByText("Earlier this week")).toBeNull();
      fireEvent.click(next);
      expect(next).toBeDisabled();

      const previous = shown.getByRole("button", { name: "Previous week" });
      for (let week = 0; week < 3; week += 1) fireEvent.click(previous);
      expect(shown.getByText("8–12 Jun 2026")).toBeVisible();
      expect(previous).toBeDisabled();
    });

    it("opens this week at a weekend on today, a day of its own, with the days gone after it", async () => {
      renderAt("/team?list=off", data, { ...tom, today: "2026-06-20" });
      const shown = await view();

      expect(shown.getByText("15–21 Jun 2026")).toBeVisible();
      expect(headings(shown)).toEqual([
        "Sat 20 Jun Nobody off",
        "Mon 15 Jun",
        "Tue 16 Jun",
        "Wed 17 Jun Nobody off",
        "Thu 18 Jun Nobody off",
        "Fri 19 Jun Nobody off",
      ]);
      expect(shown.getByText("Sat 20 Jun")).toHaveClass("day-today");
      expect(shown.getByText("Earlier this week")).toBeVisible();

      fireEvent.click(shown.getByRole("button", { name: "Next week" }));
      expect(shown.getByText("22–26 Jun 2026")).toBeVisible();
      expect(shown.queryByText(/Sat/)).toBeNull();
    });

    it("lists a Worker off all week once, above the days, which say who else is off", async () => {
      const { id } = await held(
        nimal,
        annual,
        "2026-06-22",
        "2026-06-26",
        "approved",
      );
      renderAt("/team?list=off", data, tom);
      const shown = await view();
      expect(shown.queryByText("All week")).toBeNull();

      fireEvent.click(shown.getByRole("button", { name: "Next week" }));
      expect(headings(shown)).toEqual([
        "All week",
        "Mon 22 Jun Nobody else off",
        "Tue 23 Jun",
        "Wed 24 Jun Nobody else off",
        "Thu 25 Jun Nobody else off",
        "Fri 26 Jun Nobody else off",
      ]);
      const linksIn = (list: string) =>
        within(shown.getByRole("list", { name: list })).getAllByRole("link");
      expect(linksIn("All week")).toHaveLength(1);
      expect(linksIn("All week")[0]).toHaveAccessibleName(
        `${nimal.name}: Annual leave (Approved)`,
      );
      expect(linksIn("All week")[0]).toHaveAttribute(
        "href",
        `/team/${nimal.id}?list=off`,
      );
      expect(linksIn("Tue 23 Jun")).toHaveLength(1);
      expect(linksIn("Tue 23 Jun")[0]).toHaveAccessibleName(
        `${esther.name}: Annual leave (Requested)`,
      );
      await owner
        .updateTable("timeOff")
        .set({ state: "cancelled" })
        .where("id", "=", id)
        .execute();
    });

    it("comes back from a Worker to where it was", async () => {
      renderAt("/team?list=off", data, tom);

      const shown = await view();
      fireEvent.click(shown.getByRole("button", { name: "Next week" }));
      fireEvent.click(
        shown.getByRole("link", {
          name: `${esther.name}: Annual leave (Requested)`,
        }),
      );
      await waitFor(() =>
        expect(location()).toBe(`/team/${esther.id}?list=off`),
      );
      fireEvent.click(
        await screen.findByRole("link", { name: "Back to Who’s off" }),
      );

      await waitFor(() => expect(location()).toBe("/team?list=off"));
      expect((await view()).getByText("22–26 Jun 2026")).toBeVisible();
    });

    it("leaves a wide screen on Workers, which its own switch says", async () => {
      renderAt("/team?list=off", data, tom);

      const switches = (await shown()).getAllByRole("group", {
        name: "Team’s lists",
      });
      const current = switches.map(
        (one) => one.querySelector("[aria-current]")!.textContent,
      );
      expect(current).toEqual(["Who’s off 1", "Workers"]);
      expect(switches[0]!.parentElement).toHaveClass("md:hidden");
      expect(switches[1]!.parentElement).toHaveClass("max-md:hidden");
      expect(await groups()).toContainEqual([
        "Brightside Homes",
        namesOf(brightside),
      ]);
    });
  });

  it("isn't beside a Worker's page", async () => {
    renderAt(`/team/${kenji.id}`, data, tom);

    expect(
      await screen.findByRole("heading", { level: 2, name: kenji.name }),
    ).toBeVisible();
    expect(
      screen.queryByRole("region", { name: "Who’s off" }),
    ).not.toBeInTheDocument();
  });
});

describe("recording, correcting, cancelling and ending", () => {
  const jimmy = worker("Jimmy Kalsakau");
  const carolina = worker("Carolina Peña");
  const rodrigo = worker("Rodrigo Benítez");
  const brice = worker("Brice Ngono");
  const hector = worker("Héctor Cifuentes");
  /** The selected Worker's region, once its calendar shows. */
  const page = async () => {
    const shown = within(
      await screen.findByRole("region", { name: "Selected Worker" }),
    );
    await shown.findAllByRole("heading", { name: /\w+ 2026$/ });
    return shown;
  };
  const dayButton = (day: string) =>
    screen.getByLabelText(new RegExp(`^${day}:`));
  /** The recording dialog's form, once it shows. */
  const recording = async () =>
    within(await screen.findByRole("form", { name: "Time off" }));
  /** The opened Time off, once it shows in its dialog. */
  const opened = async () =>
    within(
      within(await screen.findByRole("dialog", { name: "Time off" })).getByRole(
        "region",
        { name: "Opened Time off" },
      ),
    );
  /** Posts `values` to the Worker's page's action, as `as`. */
  const post = (
    workerId: string,
    values: Record<string, string>,
    as: { email: string; grants: Grants },
  ) =>
    teamWorkerAction({
      request: new Request(`http://time.test/team/${workerId}`, {
        method: "POST",
        body: new URLSearchParams(values),
      }),
      params: { workerId },
      context: contextOf(data, { policies, timeOff, ...as }),
    } as unknown as Parameters<typeof teamWorkerAction>[0]);

  it("records Leave clicked on the calendar, Approved, warning where the Worker couldn't have entered it", async () => {
    renderAt(`/team/${jimmy.id}/2026`, data, approverOf(jimmy.id));
    await page();

    fireEvent.click(dayButton("Monday 1 June 2026"));
    fireEvent.click(dayButton("Tuesday 2 June 2026"));
    const form = await recording();
    expect(form.getByRole("combobox", { name: "Type" })).toHaveTextContent(
      "Sickness",
    );
    await chooseOption(form, "Type", /^Annual leave \(in /);
    const counts = form.getByRole("region", { name: "What it counts" });
    expect(counts).toHaveTextContent("Counts 2 days");
    expect(counts).toHaveTextContent(
      `${jimmy.name} couldn’t have entered this themself: Annual leave can’t start before 15 Jun 2026.`,
    );
    expect(form.getByText("Recording it approves it.")).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "Record Leave" }));
    await dialogClosed();

    expect(
      await screen.findByLabelText(
        "Monday 1 June 2026: Working day, 8 hours, Annual leave (Approved)",
      ),
    ).toBeInTheDocument();
  });

  it("records Absence from the button, warning when it's more than the Balance has left", async () => {
    renderAt(`/team/${carolina.id}/2026`, data, approverOf(carolina.id));
    await page();

    fireEvent.click(
      screen.getByText("Record Time off", { selector: "button" }),
    );
    const form = await recording();
    expect(form.getByLabelText("First day")).toBeInTheDocument();
    fireEvent.click(form.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("form", { name: "Time off" }),
      ).not.toBeInTheDocument(),
    );

    fireEvent.click(dayButton("Monday 6 July 2026"));
    fireEvent.click(dayButton("Friday 28 August 2026"));
    const leave = await recording();
    expect(leave.getByRole("combobox", { name: "Type" })).toHaveTextContent(
      "Annual leave",
    );
    expect(
      leave.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent(/more Annual leave than is left/);
  });

  it("records Open Absence for a Worker who rings in sick", async () => {
    renderAt(`/team/${rodrigo.id}/2026`, data, approverOf(rodrigo.id));
    await page();

    fireEvent.click(dayButton("Friday 12 June 2026"));
    fireEvent.click(dayButton("Friday 12 June 2026"));
    const form = await recording();
    fireEvent.click(
      form.getByLabelText("They don’t know when they’ll be back"),
    );
    fireEvent.click(form.getByRole("button", { name: "Record Absence" }));
    await dialogClosed();

    expect(
      await screen.findByLabelText(
        "Monday 15 June 2026: Working day, 8 hours, Sickness (Recorded), today",
      ),
    ).toBeInTheDocument();
  });

  it("corrects the dates of Approved Leave gone by, its state staying", async () => {
    const leave = await held(
      brice,
      annual,
      "2026-06-15",
      "2026-06-17",
      "approved",
    );
    renderAt(
      `/team/${brice.id}/2026?timeoff=${leave.id}`,
      data,
      approverOf(brice.id),
    );

    fireEvent.click(
      (await opened()).getByRole("button", { name: "Correct dates" }),
    );
    const correcting = within(
      await screen.findByRole("form", { name: "Change dates" }),
    );
    expect(correcting.getByText(/It stays Approved/)).toBeVisible();
    fireEvent.click(correcting.getByLabelText("To midday"));
    fireEvent.click(correcting.getByRole("button", { name: "Save" }));

    const shown = await opened();
    expect(
      await shown.findByText(
        /^Changed to 15 Jun 2026 – 17 Jun 2026 \(morning\) by Tom Owner/,
      ),
    ).toBeVisible();
    expect(shown.getByText("Approved")).toBeVisible();
    expect(shown.getByText("Approved")).toHaveAttribute("data-tone", "success");
  });

  it("cancels Approved Leave with a reason, shown in its History", async () => {
    const leave = await held(
      hector,
      annual,
      "2026-07-20",
      "2026-07-20",
      "approved",
    );
    renderAt(
      `/team/${hector.id}/2026?timeoff=${leave.id}`,
      data,
      approverOf(hector.id),
    );

    const shown = await opened();
    fireEvent.click(shown.getByRole("button", { name: "Cancel Time off" }));
    fireEvent.change(
      shown.getByRole("textbox", { name: `Why, for ${hector.name} to read` }),
      { target: { value: "Booked in error" } },
    );
    fireEvent.click(shown.getByRole("button", { name: "Cancel it" }));

    expect(await shown.findByText(/^Cancelled by Tom Owner/)).toBeVisible();
    expect(shown.getByText("“Booked in error”")).toBeVisible();
    expect(await findToast("status")).toHaveTextContent(
      `Cancelled ${hector.name}’s Annual leave`,
    );
  });

  it("ends Open Absence, and points to the Leave it runs into", async () => {
    const leave = await held(
      jimmy,
      annual,
      "2026-06-17",
      "2026-06-17",
      "approved",
    );
    const absence = await timeOff.addOpenAbsence(
      {
        workerId: jimmy.id,
        typeId: sickness.id,
        firstDay: "2026-06-08",
        startsAfternoon: false,
      },
      "2026-06-18",
    );
    const { id } = (absence as { value: { id: string } }).value;
    renderAt(`/team/${jimmy.id}/2026?timeoff=${id}`, data, {
      ...approverOf(jimmy.id),
      today: "2026-06-18",
    });

    const shown = await opened();
    expect(
      shown.getByRole("button", { name: /Annual leave, 17 Jun 2026/ }),
    ).toBeVisible();
    fireEvent.click(shown.getByRole("button", { name: "End it" }));
    const ending = within(
      await screen.findByRole("form", { name: "End Absence" }),
    );
    fireEvent.click(ending.getByRole("button", { name: "Save" }));
    expect(await ending.findByText(/cancel or cut that first/)).toBeVisible();
    expect(leave).toBeTruthy();
  });

  it("says at the choice that Open Absence can't end at the midday it starts, as the server does", async () => {
    const added = await timeOff.addOpenAbsence(
      {
        workerId: brice.id,
        typeId: sickness.id,
        firstDay: "2026-09-17",
        startsAfternoon: true,
      },
      "2026-09-17",
      { recording: true },
    );
    if (!added.ok) throw new Error(`Refused: ${added.failure}`);
    renderAt(`/team/${brice.id}/2026?timeoff=${added.value.id}`, data, {
      ...approverOf(brice.id),
      today: "2026-09-17",
    });
    fireEvent.click((await opened()).getByRole("button", { name: "End it" }));
    const ending = within(
      await screen.findByRole("form", { name: "End Absence" }),
    );
    const wrong = "It starts that afternoon, so it can’t end at midday";
    const ends = ending.getByRole("radiogroup", { name: "Ends" });

    fireEvent.click(ending.getByRole("radio", { name: "To midday" }));
    expect(ends).toHaveAccessibleDescription(wrong);
    fireEvent.click(ending.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(ending.getByRole("button", { name: "Save" })).toBeEnabled(),
    );
    expect(ends).toHaveAccessibleDescription(wrong);
    expect(ends).toBeInvalid();
    expect(ending.getByRole("button", { name: /^Last day/ })).toBeValid();

    fireEvent.click(
      ending.getByRole("radio", { name: "To the end of the day" }),
    );
    expect(ends).toBeValid();
  });

  it("offers no recording on an Archived Worker's page, but correcting, only to cut, and cancelling", async () => {
    const id = "01KZ0000000000000000000TA2";
    await owner
      .insertInto("timeOff")
      .values({
        id,
        workerId: archived.id,
        typeId: annual.id,
        state: "approved",
        firstDay: "2026-03-03",
        lastDay: "2026-03-03",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    renderAt(
      `/team/${archived.id}/2026?archived&timeoff=${id}`,
      data,
      approverOf(archived.id),
    );

    const shown = await opened();
    expect(
      shown.getByRole("button", { name: "Cancel Time off" }),
    ).toBeVisible();
    expect(shown.getByRole("button", { name: "Correct dates" })).toBeVisible();
    expect(
      screen.queryByText("Record Time off", { selector: "button" }),
    ).not.toBeInTheDocument();
    expect(
      await post(
        archived.id,
        {
          intent: "change-time-off",
          id,
          firstDay: "2026-03-03",
          lastDay: "2026-03-04",
        },
        approverOf(archived.id),
      ),
    ).toMatchObject({
      init: { status: 400 },
      data: {
        errors: {
          form: "They’re Archived, so a correction can only take days off",
        },
      },
    });
  });

  it("corrects Open Absence's first day, keeping it open", async () => {
    const ines = worker("Inês Carvalho");
    const absence = await timeOff.addOpenAbsence(
      {
        workerId: ines.id,
        typeId: sickness.id,
        firstDay: "2026-06-10",
        startsAfternoon: false,
      },
      "2026-06-15",
    );
    const { id } = (absence as { value: { id: string } }).value;
    renderAt(`/team/${ines.id}/2026?timeoff=${id}`, data, approverOf(ines.id));

    fireEvent.click(
      (await opened()).getByRole("button", { name: "Correct dates" }),
    );
    const correcting = within(
      await screen.findByRole("form", { name: "Correct first day" }),
    );
    expect(
      correcting.getByText(/It stays Recorded, with no last day/),
    ).toBeVisible();
    fireEvent.click(correcting.getByLabelText("From the afternoon"));
    fireEvent.click(correcting.getByRole("button", { name: "Save" }));

    expect(
      await (
        await opened()
      ).findByText(/^Changed to start 10 Jun 2026 \(afternoon\) by Tom Owner/),
    ).toBeVisible();
  });

  it("offers no recording on the User's own page", async () => {
    renderAt(`/team/${sanne.id}/2026`, data, {
      email: sanne.email,
      grants: {
        ...on(idsOf(acme), approving),
        ...on([sanne.id], ["can_view", "can_manage_time", "owner"]),
      },
    });
    await page();

    expect(
      screen.queryByText("Record Time off", { selector: "button" }),
    ).not.toBeInTheDocument();
  });

  it("lets can_manage_time record Absence, but not Leave, nor correct or cancel", async () => {
    const managing = {
      email: "manager@example.com",
      grants: on([hector.id], ["can_view", "can_manage_time"]),
    };
    const day = (date: string) => ({
      firstDay: date,
      lastDay: date,
    });

    expect(
      await post(
        hector.id,
        { intent: "add-time-off", typeId: sickness.id, ...day("2026-06-02") },
        managing,
      ),
    ).toEqual({ intent: "add-time-off", ok: true });
    await expect(
      post(
        hector.id,
        { intent: "add-time-off", typeId: annual.id, ...day("2026-06-03") },
        managing,
      ),
    ).rejects.toMatchObject({ init: { status: 403 } });
    const [recorded] = await timeOff.standingTimeOff(
      hector.id,
      "2026-06-02",
      "2026-06-02",
    );
    for (const values of [
      { intent: "change-time-off", id: recorded!.id, ...day("2026-06-04") },
      { intent: "cancel-time-off", id: recorded!.id },
    ]) {
      await expect(post(hector.id, values, managing)).rejects.toMatchObject({
        init: { status: 403 },
      });
    }
  });

  it("refuses new Time off for an Archived Worker, saying why", async () => {
    const result = await post(
      archived.id,
      {
        intent: "add-time-off",
        typeId: annual.id,
        firstDay: "2026-07-01",
        lastDay: "2026-07-01",
      },
      approverOf(archived.id),
    );

    expect(result).toMatchObject({
      init: { status: 400 },
      data: {
        errors: { form: "They’re Archived, so no new Time off can be added" },
      },
    });
  });
});

describe("deciding a request for an Arrival", () => {
  const aminata = worker("Aminata Diop");
  const aminatasApprover = approverOf(aminata.id);
  const page = async () =>
    within(await screen.findByRole("region", { name: "Selected Worker" }));
  let paternityTypeId: string | undefined;
  const paternityId = () => paternityTypeId!;
  /** Posts `values` to Aminata's page's action, as her Approver. */
  const post = (values: Record<string, string>) =>
    teamWorkerAction({
      request: new Request(`http://time.test/team/${aminata.id}`, {
        method: "POST",
        body: new URLSearchParams(values),
      }),
      params: { workerId: aminata.id },
      context: contextOf(data, { policies, timeOff, ...aminatasApprover }),
    } as unknown as Parameters<typeof teamWorkerAction>[0]);

  it("shows its Arrival, its count in weeks and what it leaves, and approves it", async () => {
    const senegal = await policies.addPolicy({
      country: "SN",
      region: null,
      accountId: null,
    });
    if (!senegal.ok) throw new Error("Senegal's Policy wasn't added");
    const paternity = await policies.addType({
      name: "Paternity leave",
      family: "leave",
    });
    if (!paternity.ok) throw new Error("Paternity leave was refused");
    paternityTypeId = paternity.value.id;
    await policies.setPolicyType(
      senegal.value.id,
      paternity.value.id,
      {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 2,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 8, unit: "weeks" } },
          mostBlocks: 2,
        },
      },
      setUpDay,
    );
    // Monday 7 to Friday 18 September 2026: 1 week 5 days.
    const asked = await timeOff.addTimeOff(
      {
        workerId: aminata.id,
        typeId: paternity.value.id,
        firstDay: "2026-09-07",
        lastDay: "2026-09-18",
        startsAfternoon: false,
        endsMorning: false,
        newArrival: { kind: "birth", children: 1, expectedDate: "2026-09-07" },
      },
      "2026-06-15",
    );
    if (!asked.ok) throw new Error(`Refused: ${JSON.stringify(asked)}`);
    renderAt(`/team/${aminata.id}/2026`, data, aminatasApprover);

    const card = within(
      await (await page()).findByRole("region", { name: "To decide" }),
    ).getByRole("article");
    expect(card).toHaveTextContent("Paternity leave");
    expect(card).toHaveTextContent(
      "Asks for 1 week 5 days, 7 Sep 2026 – 18 Sep 2026",
    );
    expect(card).toHaveTextContent("Birth, due 7 Sep 2026");
    expect(agreesTo(card)).toHaveTextContent(
      /^Within what they haveLeft of 2 weeks, to take by 1 Nov 2026: 2 weeks → 2 days$/,
    );
    expect(card).not.toHaveTextContent("doesn’t count");
    expect(card).toHaveAccessibleName("Leave for Birth, due 7 Sep 2026");
    expect(card).toHaveTextContent(
      "None of this Arrival’s Leave is Approved yet: approving it accepts the Arrival too, so check any certificate first. Time doesn’t keep it.",
    );
    expect(
      within(card).queryByRole("button", { name: "Approve all" }),
    ).not.toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Approve" }));
    await cardGone(card);

    expect(
      await screen.findByLabelText(
        "Saturday 12 September 2026: Weekend, Paternity leave (Approved)",
      ),
    ).toBeInTheDocument();
  });

  it("shows the Arrival's card, and warns the Approver of a deficit and a Block past the most", async () => {
    const [paternity] = await policies
      .listTypes()
      .then((types) => types.filter(({ name }) => name === "Paternity leave"));
    const [arrival] = await timeOff.arrivals(aminata.id, "2026-06-15");
    // Two days from Monday 28 September, and two from Monday 12 October:
    // three Blocks of at most two, and 2 days past the 2 weeks.
    for (const [firstDay, lastDay] of [
      ["2026-09-28", "2026-09-29"],
      ["2026-10-12", "2026-10-13"],
    ] as const) {
      const asked = await timeOff.addTimeOff(
        {
          workerId: aminata.id,
          typeId: paternity!.id,
          firstDay,
          lastDay,
          startsAfternoon: false,
          endsMorning: false,
          arrivalId: arrival!.id,
        },
        "2026-06-15",
      );
      if (!asked.ok) throw new Error(`Refused: ${JSON.stringify(asked)}`);
    }
    renderAt(`/team/${aminata.id}/2026`, data, aminatasApprover);

    const balances = await (
      await page()
    ).findByRole("region", {
      name: "Balances",
    });
    const card = within(balances).getByRole("listitem", {
      name: "Paternity leave, Birth, due 7 Sep 2026",
    });
    expect(card).toHaveTextContent("2 days over");
    expect(card).toHaveTextContent(
      "0 weeks taken · 1 week 5 days booked · 4 days awaiting a decision",
    );
    expect(card).toHaveTextContent(
      "In 3 Blocks: the Policy expects at most 2.",
    );
    // Both on one card for the Arrival, each with its own decision.
    const cards = within(
      (await page()).getByRole("region", { name: "To decide" }),
    ).getAllByRole("article");
    expect(cards).toHaveLength(1);
    const arrivalCard = within(cards[0]!);
    expect(cards[0]).toHaveAccessibleName("Leave for Birth, due 7 Sep 2026");
    expect(cards[0]).toHaveTextContent(
      "Aminata Diop asks for Leave: Birth, due 7 Sep 2026",
    );
    // Some of it's Approved already.
    expect(cards[0]).not.toHaveTextContent("accepts the Arrival");
    const rows = arrivalCard.getAllByRole("listitem", {
      name: /^Paternity leave, /,
    });
    expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual([
      "Paternity leave, 28 Sep 2026 – 29 Sep 2026",
      "Paternity leave, 12 Oct 2026 – 13 Oct 2026",
    ]);
    for (const row of rows) {
      expect(row).toHaveTextContent("Asks for 2 days");
      expect(
        within(agreesTo(row))
          .getAllByRole("listitem")
          .map((line) => line.textContent),
      ).toEqual([
        "That’s 2 days more than the 2 weeks for this Arrival, to take by 1 Nov 2026.",
        "That makes 3 Blocks of Paternity leave, and the Policy expects at most 2.",
      ]);
      expect(agreesTo(row)).toHaveTextContent(
        /^2 things approving it agrees to.*Left of 2 weeks, to take by 1 Nov 2026: 0 weeks → 2 days over$/,
      );
      expect(
        within(row).getByRole("button", { name: "Approve" }),
      ).toBeVisible();
      expect(
        within(row).getByRole("button", { name: "Decline" }),
      ).toBeVisible();
    }
    expect(
      arrivalCard.getByRole("button", { name: "Approve all" }),
    ).toBeVisible();
    expect(
      arrivalCard.getByRole("button", { name: "Decline all" }),
    ).toBeVisible();
  });

  it("keeps other requests on their own cards, counts each to decide, and approves the rest of an Arrival's when one was Cancelled meanwhile", async () => {
    const asked = await timeOff.addTimeOff(
      {
        workerId: aminata.id,
        typeId: annual.id,
        firstDay: "2026-11-02",
        lastDay: "2026-11-03",
        startsAfternoon: false,
        endsMorning: false,
      },
      "2026-06-15",
    );
    if (!asked.ok) throw new Error(`Refused: ${JSON.stringify(asked)}`);
    renderAt(`/team/${aminata.id}/2026`, data, aminatasApprover);

    expect(
      within(await row(aminata.name)).getByText("3 to decide"),
    ).toBeVisible();
    const toDecide = within(
      (await page()).getByRole("region", { name: "To decide" }),
    );
    const cards = toDecide.getAllByRole("article");
    expect(cards.map((card) => card.getAttribute("aria-label"))).toEqual([
      "Leave for Birth, due 7 Sep 2026",
      "Annual leave, 2 Nov 2026 – 3 Nov 2026",
    ]);
    // Aminata withdraws one while the page is open.
    const [arrival] = await timeOff.arrivals(aminata.id, "2026-06-15");
    const october = await owner
      .selectFrom("timeOff")
      .select("id")
      .where("arrivalId", "=", arrival!.id)
      .where("firstDay", "=", "2026-10-12")
      .executeTakeFirstOrThrow();
    const withdrawn = await timeOff.cancelOwnTimeOff(
      { id: october.id, workerId: aminata.id },
      "2026-06-15",
    );
    if (!withdrawn.ok) throw new Error("It wasn't withdrawn");
    fireEvent.click(
      within(cards[0]!).getByRole("button", { name: "Approve all" }),
    );
    await cardGone(cards[0]!);

    const undecided = await screen.findByRole("alert");
    expect(undecided).toHaveAttribute("data-tone", "critical");
    expect(undecided).toHaveTextContent(
      "Paternity leave, 12 Oct 2026 – 13 Oct 2026 wasn’t decided: it was Cancelled meanwhile.",
    );
    expect(
      await screen.findByLabelText(
        "Monday 28 September 2026: Working day, 8 hours, Paternity leave (Approved)",
      ),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        toDecide
          .getAllByRole("article")
          .map((card) => card.getAttribute("aria-label")),
      ).toEqual(["Annual leave, 2 Nov 2026 – 3 Nov 2026"]),
    );
  });

  it("approves the rest of an Arrival's when one was edited meanwhile, and says which", async () => {
    const [arrival] = await timeOff.arrivals(aminata.id, "2026-06-15");
    const paternityLeave = arrival!.types[0]!.typeId;
    const ask = async (firstDay: string, lastDay: string) => {
      const asked = await timeOff.addTimeOff(
        {
          workerId: aminata.id,
          typeId: paternityLeave,
          firstDay,
          lastDay,
          startsAfternoon: false,
          endsMorning: false,
          arrivalId: arrival!.id,
        },
        "2026-06-15",
      );
      if (!asked.ok) throw new Error(`Refused: ${JSON.stringify(asked)}`);
      return asked.value.id;
    };
    const kept = await ask("2026-10-19", "2026-10-19");
    const moved = await ask("2026-10-21", "2026-10-21");
    renderAt(`/team/${aminata.id}/2026`, data, aminatasApprover);
    const button = await screen.findByRole("button", { name: "Approve all" });
    const edited = await timeOff.changeOwnTimeOff(
      {
        id: moved,
        workerId: aminata.id,
        firstDay: "2026-10-21",
        lastDay: "2026-10-22",
        startsAfternoon: false,
        endsMorning: false,
      },
      "2026-06-15",
    );
    if (!edited.ok) throw new Error(edited.failure);
    fireEvent.click(button);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Paternity leave, now 21 Oct 2026 – 22 Oct 2026, wasn’t decided: its dates or days changed since you opened it. Check it and decide again.",
    );
    expect(
      screen.getByRole("article", { name: "Leave for Birth, due 7 Sep 2026" }),
    ).toHaveTextContent("Asks for 2 days, 21 Oct 2026 – 22 Oct 2026");
    const stateOf = async (id: string) =>
      (await timeOff.ownTimeOff(aminata.id, id, "2026-06-15"))?.timeOff.state;
    expect(await stateOf(kept)).toBe("approved");
    expect(await stateOf(moved)).toBe("requested");
  });

  it("asks an Approver to agree to days a moved Window left outside, the page saying so only of other Time off", async () => {
    const moussa = worker("Moussa Ndiaye");
    const ask = async (
      firstDay: string,
      lastDay: string,
      arrival: { arrivalId: string } | { newArrival: object },
    ) => {
      const asked = await timeOff.addTimeOff(
        {
          workerId: moussa.id,
          typeId: paternityId(),
          firstDay,
          lastDay,
          startsAfternoon: false,
          endsMorning: false,
          ...arrival,
        } as Parameters<typeof timeOff.addTimeOff>[0],
        "2026-06-15",
      );
      if (!asked.ok) throw new Error(`Refused: ${JSON.stringify(asked)}`);
      return asked.value;
    };
    const facts = { kind: "birth" as const, children: 1 };
    const first = await ask("2026-09-07", "2026-09-08", {
      newArrival: { ...facts, expectedDate: "2026-09-07" },
    });
    const [arrival] = await timeOff.arrivals(moussa.id, "2026-06-15");
    const moved = await timeOff.editArrival(
      {
        ...facts,
        id: arrival!.id,
        workerId: moussa.id,
        expectedDate: "2026-09-14",
        actualDate: null,
      },
      "approver",
      "2026-06-15",
    );
    if (!moved.ok) throw new Error(`Refused: ${JSON.stringify(moved)}`);
    const shownPage = async () => {
      renderAt(`/team/${moussa.id}/2026`, data, approverOf(moussa.id));
      return page();
    };
    const card = async (shown: Awaited<ReturnType<typeof page>>) =>
      within(await shown.findByRole("region", { name: "To decide" })).getByRole(
        "article",
      );
    const outside = { name: "Outside an Arrival’s Window" };

    const alone = await shownPage();
    expect(agreesTo(await card(alone))).toHaveTextContent(
      /^1 thing approving it agrees to2 days of Paternity leave are before 14 Sep 2026, when it may start\. They stay and keep counting unless someone changes their dates\.Left of 2 weeks/,
    );
    expect(alone.queryByRole("region", outside)).not.toBeInTheDocument();

    // Once Approved, no card says it, so the page does; a request inside
    // the Window beside it has nothing to flag.
    cleanup();
    await owner
      .updateTable("timeOff")
      .set({ state: "approved" })
      .where("id", "=", first.id)
      .execute();
    await ask("2026-09-14", "2026-09-15", { arrivalId: arrival!.id });
    const beside = await shownPage();
    expect(agreesTo(await card(beside))).toHaveTextContent(
      /^Within what they have/,
    );
    expect(beside.getByRole("region", outside)).toHaveTextContent(
      "2 days of Paternity leave are before 14 Sep 2026",
    );
  });

  it("records leave for a new Arrival, passing its one step, saying who will see it", async () => {
    renderAt(`/team/${aminata.id}/2026`, data, aminatasApprover);

    fireEvent.click(
      await (await page()).findByRole("button", { name: "Record Time off" }),
    );
    const form = within(await screen.findByRole("form", { name: "Time off" }));
    await chooseOption(form, "Type", /^Paternity leave \(in /);
    fireEvent.click(
      within(
        form.getByRole("radiogroup", { name: "Which Arrival?" }),
      ).getByRole("radio", { name: "A new one" }),
    );
    expect(
      form.getByText(
        /^Aminata Diop and all their Approvers will see this Arrival/,
      ),
    ).toBeVisible();

    const recorded = await post({
      intent: "add-time-off",
      typeId: paternityId(),
      firstDay: "2026-12-07",
      lastDay: "2026-12-13",
      arrival: "new",
      kind: "placement",
      expectedDate: "2026-12-07",
      children: "2",
    });

    expect(recorded).toEqual({ intent: "add-time-off", ok: true });
    const arrivals = await timeOff.arrivals(aminata.id, "2026-06-15");
    expect(arrivals.at(-1)).toMatchObject({
      kind: "placement",
      children: 2,
      expectedDate: "2026-12-07",
      types: [expect.objectContaining({ booked: 7, awaiting: 0 })],
    });
  });
});

describe("putting an Arrival right as an Approver", () => {
  const juliana = worker("Juliana Ospina");
  const aoife = worker("Aoife Byrne");
  const page = async () =>
    within(await screen.findByRole("region", { name: "Selected Worker" }));
  const card = async (name: string) =>
    within(
      await (await page()).findByRole("region", { name: "Balances" }),
    ).getByRole("listitem", { name });
  /** A Birth due 6 Jul 2026, two weeks of leave from 22 June, born 3 July. */
  const born = async (w: typeof juliana, maternityId: string) => {
    const asWorker = createTimeOffData(
      db,
      { id: `auth0|${w.name}`, name: w.name, email: w.email },
      memoryPublisher(),
    );
    const asked = await asWorker.addTimeOff(
      {
        workerId: w.id,
        typeId: maternityId,
        firstDay: "2026-06-22",
        lastDay: "2026-07-05",
        startsAfternoon: false,
        endsMorning: false,
        newArrival: { kind: "birth", children: 1, expectedDate: "2026-07-06" },
      },
      "2026-06-15",
    );
    if (!asked.ok) throw new Error(`Refused: ${JSON.stringify(asked)}`);
    await asWorker.editArrival(
      {
        id: asked.value.arrivalId!,
        workerId: w.id,
        kind: "birth",
        children: 1,
        expectedDate: "2026-07-06",
        actualDate: "2026-07-03",
      },
      "worker",
      "2026-07-10",
    );
  };

  beforeAll(async () => {
    const added = await policies.addType({
      name: "Maternity leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("Maternity leave was refused");
    for (const country of ["CO", "IE"] as const) {
      const policy = await policies.addPolicy({
        country,
        region: null,
        accountId: null,
      });
      if (!policy.ok) throw new Error(`${country}'s Policy wasn't added`);
      await policies.setPolicyType(
        policy.value.id,
        added.value.id,
        {
          approval: true,
          backdating: "unlimited",
          counting: {
            per: "arrival",
            unit: "weeks",
            allowance: 14,
            allowanceForSeveral: null,
            window: {
              opensWeeksBefore: 4,
              closes: { count: 1, unit: "years" },
            },
            mostBlocks: null,
          },
        },
        setUpDay,
      );
    }
    await born(juliana, added.value.id);
    await born(aoife, added.value.id);
  });

  it("edits it after the date of birth is in, takes that date away, and keeps each edit in its History", async () => {
    renderAt(`/team/${juliana.id}/2026`, data, {
      ...approverOf(juliana.id),
      today: "2026-07-10",
    });

    const before = await card("Maternity leave, Birth, 3 Jul 2026");
    expect(
      within(before).queryByRole("button", { name: "Add date of birth" }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      within(before).getByRole("button", { name: "Edit Arrival" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Edit Arrival" });
    expect(within(dialog).getByLabelText("Date of birth")).toHaveTextContent(
      "3 Jul 2026",
    );
    fireEvent.click(within(dialog).getByLabelText("Date of birth"));
    fireEvent.click(await screen.findByRole("button", { name: "Clear" }));
    expect(
      within(dialog).getByRole("region", { name: "What it does" }),
    ).toHaveTextContent(
      "Maternity leave may then be taken from 8 Jun 2026 to 5 Jul 2027.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await dialogClosed();

    const after = await card("Maternity leave, Birth, due 6 Jul 2026");
    fireEvent.click(
      within(after).getByRole("button", { name: "Edit Arrival" }),
    );
    await dialogOpened();
    const reopened = await screen.findByRole("dialog", {
      name: "Edit Arrival",
    });
    const history = within(reopened).getByRole("region", { name: "History" });
    expect(history).toHaveTextContent(
      /Date of birth taken away \(it was 3 Jul 2026\) by Tom Owner/,
    );
    expect(history).toHaveTextContent(
      /Date of birth put in as 3 Jul 2026 by Juliana Ospina/,
    );
  });

  it("asks afresh who's editing: an Administrator who is the Worker counts as the Worker, and a User who's neither may not", async () => {
    const [arrival] = await timeOff.arrivals(juliana.id, "2026-07-10");
    const post = (grants: Grants) =>
      teamWorkerAction({
        request: new Request(`http://time.test/team/${juliana.id}`, {
          method: "POST",
          body: new URLSearchParams({
            intent: "edit-arrival",
            id: arrival!.id,
            kind: "birth",
            expectedDate: "2026-07-06",
            actualDate: "2026-07-01",
            children: "1",
          }),
        }),
        params: { workerId: juliana.id },
        context: contextOf(data, {
          policies,
          timeOff,
          today: "2026-07-10",
          grants,
        }),
      } as unknown as Parameters<typeof teamWorkerAction>[0]);
    // Its date is in (put in again if an earlier case took it away).
    await timeOff.editArrival(
      { ...arrival!, workerId: juliana.id, actualDate: "2026-07-03" },
      "approver",
      "2026-07-10",
    );

    const asTheWorker = await post({
      [`worker:${juliana.id}`]: ["can_view", "owner", "can_manage_time"],
    });
    expect(asTheWorker).toMatchObject({
      data: {
        errors: {
          form: "Its date is in, so only an Approver can change it now",
        },
      },
    });
    await expect(
      post({ [`worker:${juliana.id}`]: ["can_view"] }),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect((await timeOff.arrivals(juliana.id, "2026-07-10"))[0]).toMatchObject(
      { actualDate: "2026-07-03" },
    );
  });

  it("lets nobody edit it while the Worker is Archived", async () => {
    await owner
      .updateTable("workerCopies")
      .set({ archived: true })
      .where("id", "=", aoife.id)
      .execute();
    try {
      renderAt(`/team/${aoife.id}/2026`, data, {
        ...approverOf(aoife.id),
        today: "2026-07-10",
      });

      const archivedCard = await card("Maternity leave, Birth, 3 Jul 2026");
      expect(
        within(archivedCard).queryByRole("button", { name: "Edit Arrival" }),
      ).not.toBeInTheDocument();
      fireEvent.click(
        within(archivedCard).getByRole("button", { name: "Arrival History" }),
      );
      const dialog = await screen.findByRole("dialog", { name: "Arrival" });
      expect(dialog).toHaveTextContent(
        "They’re Archived, so nobody can change it.",
      );
    } finally {
      await owner
        .updateTable("workerCopies")
        .set({ archived: false })
        .where("id", "=", aoife.id)
        .execute();
    }
  });
});

describe("a Worker's Balance in hours in Team", () => {
  it("sums the counted days' minutes, in hours and minutes", async () => {
    const rafael = worker("Rafael Almonte");
    const added = await policies.addType({
      name: "Team hourly leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("Team hourly leave was refused");
    const country = await policies.addPolicy({
      country: "DO",
      region: null,
      accountId: null,
    });
    if (!country.ok) throw new Error("Dominican Republic was refused");
    await policies.setPolicyType(
      country.value.id,
      added.value.id,
      {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "hours",
          allowance: 75 * 60 + 34,
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );
    // Monday 1 June, gone, and Tuesday 2 in the morning: 8h and 4h.
    const asked = await timeOff.addTimeOff(
      {
        workerId: rafael.id,
        typeId: added.value.id,
        firstDay: "2026-06-01",
        lastDay: "2026-06-02",
        startsAfternoon: false,
        endsMorning: true,
      },
      "2026-06-15",
    );
    expect(asked.ok).toBe(true);

    renderAt(`/team/${rafael.id}/2026`, data, {
      ...approverOf(rafael.id),
      today: "2026-06-15",
    });

    const balance = within(
      within(await screen.findByRole("region", { name: "Balances" }))
        .getByText("Team hourly leave")
        .closest("li")!,
    );
    expect(balance.getByText("63h 34m left")).toBeVisible();
    expect(balance.getByText("of 75h 34m")).toBeVisible();
    expect(
      balance.getByText("12h taken · 0h booked · 0h awaiting a decision"),
    ).toBeVisible();
  });
});
