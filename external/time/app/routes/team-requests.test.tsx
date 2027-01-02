import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { FgaUnavailable } from "@poc/fga";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { findToast } from "@poc/ui/testing";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { decideAsShown } from "../../db/decide-as-shown.ts";
import { seededAccount } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { doesNotCount } from "../lib/policies";
import { setApprovalWorkflow } from "../test/approval-workflow.ts";
import { filterSwitch, openFilters } from "../test/list";
import { contextOf, location, renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";
import { worker } from "../test/worker.ts";
import { action as teamAction } from "./team";

// Team's Requests (ADR 0126): each request of a Worker the User manages the
// time of, by who it waits for.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const priya = {
  id: "auth0|priya",
  name: "Priya Shah",
  email: "priya@example.com",
};
/** Whose decisions the pages make: `contextOf`'s User. */
const user = { id: "auth0|user", name: "A User", email: "user@example.com" };
const policies = createPoliciesData(db, user, memoryPublisher());
const timeOff = createTimeOffData(db, user, memoryPublisher());
const asPriya = createTimeOffData(db, priya, memoryPublisher());

const today = "2026-06-15";

/** On Acme, whose requests pass a Workforce manager, then an HR manager. */
const oliver = worker("Oliver Bennett");
const sanne = worker("Sanne Visser");
/** On Brightside, which has the default. */
const callum = worker("Callum Reid");
/** On Cobalt, whose requests the HR team alone decides. */
const lotte = worker("Lotte Peeters");
const hannah = worker("Hannah Price");
const everyone = [oliver, sanne, callum, lotte, hannah];
const acme = seededAccount("Acme Construction");

const managing = ["can_view", "can_manage_time", "can_decide_time"];
const on = (workers: { id: string }[], ...relations: string[]): Grants =>
  Object.fromEntries(
    workers.map(({ id }) => [`worker:${id}`, [...managing, ...relations]]),
  );
const seen = { policies, timeOff, today };
const asManager = {
  ...seen,
  email: user.email,
  grants: on([oliver, sanne, callum], "can_approve_as_workforce_manager"),
};
const asHrTeam = {
  ...seen,
  email: user.email,
  grants: on(everyone, "can_approve_as_hr_team"),
};
const asAdministrator = {
  ...seen,
  email: user.email,
  grants: {
    ...administratorGrants(),
    ...on(everyone, "can_override_approval"),
  },
};

let leave: { id: string };
let bereavement: { id: string };
let paternity: { id: string };

beforeAll(async () => {
  const { id: defaultId } = await policies.defaultPolicy();
  const offered = async (
    name: string,
    counting: Parameters<typeof policies.setPolicyType>[2]["counting"],
  ) => {
    const added = await policies.addType({ name, family: "leave" });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(
      defaultId,
      added.value.id,
      { approval: true, backdating: "none", counting },
      setUpDay,
    );
    return added.value;
  };
  leave = await offered("Annual leave", doesNotCount);
  bereavement = await offered("Bereavement leave", {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { allowance: 3, deadline: null, mostBlocks: null },
  });
  paternity = await offered("Paternity leave", {
    per: "arrival",
    unit: "weeks",
    allowance: 2,
    allowanceForSeveral: null,
    window: { opensWeeksBefore: 0, closes: { count: 8, unit: "weeks" } },
    mostBlocks: 2,
  });
  await setApprovalWorkflow(owner, acme, [
    { approvers: [{ kind: "workforce_manager" }] },
    { approvers: [{ kind: "hr_manager" }] },
  ]);
  await setApprovalWorkflow(owner, lotte.accountId!, [
    { approvers: [{ kind: "hr_team" }] },
  ]);
  await asked(lotte, "2026-08-03");
  await asked(oliver, "2026-08-04");
  const { id } = await asked(sanne, "2026-08-05");
  await passedByPriya(sanne, id);
  await asked(callum, "2026-08-06");
  await asked(hannah, "2026-08-07");
});

/** A request of `worker`'s for one day. */
async function asked(
  { id: workerId }: { id: string },
  day: string,
  what: {
    typeId: string;
    newOccasion?: { date: string };
    newArrival?: { kind: "birth"; children: number; expectedDate: string };
    arrivalId?: string;
  } = { typeId: leave.id },
) {
  const added = await timeOff.addTimeOff(
    {
      workerId,
      ...what,
      firstDay: day,
      lastDay: day,
      startsAfternoon: false,
      endsMorning: false,
    },
    today,
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  return added.value;
}

const passedByPriya = ({ id: workerId }: { id: string }, id: string) =>
  decideAsShown(asPriya, { id, workerId, decision: "approved" }, today);

const team = async () =>
  within(await screen.findByRole("region", { name: "Team" }));
/** Each group's heading, and its requests' Workers. */
const groups = async () => {
  const shown = await team();
  await shown.findAllByRole("list", { name: /^(Waiting|Nobody)/ });
  return shown
    .getAllByRole("list", { name: /^(Waiting|Nobody)/ })
    .map((group) => [
      shown.getByRole("heading", {
        name: new RegExp(`^${group.getAttribute("aria-label")} \\d+$`),
      }).textContent,
      within(group)
        .getAllByRole("link")
        .map((row) => row.querySelector(".font-medium")!.textContent),
    ]);
};

describe("Team's Requests", () => {
  it("lists every request of the Workers they manage, by who it waits for", async () => {
    renderAt("/team?list=requests", data, asManager);

    expect(await groups()).toEqual([
      ["Waiting for you 2", [oliver.name, callum.name]],
      ["Waiting for others 1", [sanne.name]],
    ]);
    const others = screen.getByRole("list", { name: /Waiting for others/ });
    expect(others).toHaveTextContent("Annual leave, 5 Aug 2026");
    expect(others).toHaveTextContent("Waiting for an HR manager");
  });

  it("lists all for an HR team member, those the HR team alone decides among theirs", async () => {
    renderAt("/team?list=requests", data, asHrTeam);

    expect(await groups()).toEqual([
      ["Waiting for you 3", [lotte.name, callum.name, hannah.name]],
      ["Waiting for others 2", [oliver.name, sanne.name]],
    ]);
  });

  it("narrows to what Home counts for an HR team member: Unallocated Workers', and those the HR team alone decides", async () => {
    renderAt("/team?list=requests", data, asHrTeam);

    fireEvent.click(
      await filterSwitch(
        "Only Unallocated Workers’, and those only the HR team can decide (2)",
      ),
    );

    await waitFor(() => expect(location()).toBe("/team?list=requests&hr"));
    expect(await groups()).toEqual([
      ["Waiting for you 2", [lotte.name, hannah.name]],
    ]);
  });

  it("offers that filter to nobody else", async () => {
    renderAt("/team?list=requests", data, asManager);

    await groups();
    expect(
      (await openFilters()).queryByRole("switch", { name: /HR team/ }),
    ).toBeNull();
  });

  it("narrows to an Account and to what's searched for", async () => {
    renderAt(`/team?list=requests&account=${acme}&q=oli`, data, asHrTeam);

    expect(await groups()).toEqual([["Waiting for others 1", [oliver.name]]]);
    expect((await team()).getByText("Nothing waits for you.")).toBeVisible();
  });

  it("gives an Administrator what nobody else can decide in a group of its own, and nothing as theirs", async () => {
    const asked: string[] = [];
    renderAt("/team?list=requests", data, {
      ...asAdministrator,
      userLister: {
        // Only Priya is an approver of Sanne's, and she passed her first step.
        usersOf: async (object, relation) => {
          asked.push(`${object} ${relation}`);
          return object === `worker:${sanne.id}`
            ? ["PRIYA@example.com"]
            : object === `worker:${hannah.id}`
              ? []
              : ["someone@example.com"];
        },
      },
    });

    expect(await groups()).toEqual([
      ["Nobody else can decide 2", [sanne.name, hannah.name]],
      ["Waiting for others 3", [lotte.name, oliver.name, callum.name]],
    ]);
    expect(
      (await team()).getByRole("link", { name: "Requests" }),
    ).toBeVisible();
    expect(
      (await team()).queryByRole("checkbox", { name: /Choose/ }),
    ).toBeNull();
    expect(asked).toContain(`worker:${sanne.id} can_approve_as_hr_manager`);
  });

  it("still lists them for an Administrator when FGA doesn't say who else can decide, and says so", async () => {
    renderAt("/team?list=requests", data, {
      ...asAdministrator,
      userLister: {
        usersOf: () => Promise.reject(new FgaUnavailable("No answer.")),
      },
    });

    expect((await groups()).map(([name]) => name)).toEqual([
      "Waiting for others 5",
    ]);
    expect(
      (await team()).getByText(/couldn’t check whether anyone else/),
    ).toBeVisible();
  });

  it("counts only what waits for the User among its Workers too", async () => {
    renderAt("/team", data, asManager);
    const shown = await team();

    expect(
      await filterSwitch("Only with something to decide (2)"),
    ).toBeVisible();
    expect(shown.getByRole("link", { name: "Requests 2" })).toBeVisible();
    expect(
      shown.getByRole("link", { name: /Sanne Visser/ }),
    ).not.toHaveTextContent(/to decide/);
    expect(
      within(shown.getByRole("link", { name: /Oliver Bennett/ })).getByText(
        "1 to decide",
      ),
    ).toHaveAttribute("data-tone", "warning");

    cleanup();
    renderAt("/team?decide=1", data, asAdministrator);
    expect(await (await team()).findByText("No Workers match")).toBeVisible();
  });

  it("opens a request on its Worker's page, saying who approved it, who it waits for and why it isn't theirs", async () => {
    renderAt("/team?list=requests", data, asManager);
    fireEvent.click(await (await team()).findByRole("link", { name: /Sanne/ }));

    const opened = within(
      await screen.findByRole("region", { name: "Opened Time off" }),
    );
    const steps = within(
      opened.getByRole("list", { name: "Who approves it" }),
    ).getAllByRole("listitem");
    expect(steps[0]).toHaveTextContent(
      /A Workforce managerApproved by Priya Shah, \d/,
    );
    expect(steps[1]).toHaveTextContent(/An HR managerWaiting$/);
    expect(
      opened.getByText("Only an HR manager can decide this Approval step."),
    ).toBeVisible();
    expect(location()).toMatch(
      new RegExp(`^/team/${sanne.id}(/2026)?\\?list=requests&timeoff=`),
    );
  });

  it("says who comes next, by role", async () => {
    renderAt("/team?list=requests", data, asManager);
    fireEvent.click(
      await (await team()).findByRole("link", { name: /Oliver/ }),
    );

    const steps = within(
      await screen.findByRole("list", { name: "Who approves it" }),
    ).getAllByRole("listitem");
    expect(steps[0]).toHaveTextContent(/A Workforce managerWaiting$/);
    expect(steps[1]).toHaveTextContent(/An HR managerNext$/);
  });
});

describe("an opened request's steps", () => {
  it("say who overrode one, and why", async () => {
    const one = await asked(oliver, "2026-10-06");
    const { shown } = (await timeOff.ownTimeOff(oliver.id, one.id, today))!;
    await asPriya.decideTimeOff(
      {
        id: one.id,
        workerId: oliver.id,
        shown,
        roles: { own: false, kinds: [], overrides: true },
        decision: "approved",
        reason: "Tom is away",
      },
      today,
    );
    renderAt(`/team/${oliver.id}?timeoff=${one.id}`, data, asManager);

    const [first] = within(
      await screen.findByRole("list", { name: "Who approves it" }),
    ).getAllByRole("listitem");
    expect(first).toHaveTextContent(
      /A Workforce managerOverridden by Priya Shah, .*“Tom is away”$/,
    );
    await owner
      .updateTable("timeOff")
      .set({ state: "cancelled" })
      .where("id", "=", one.id)
      .execute();
  });
});

describe("approving several", () => {
  const post = async (
    requests: object[],
    as: Parameters<typeof contextOf>[1] = asManager,
  ) =>
    teamAction({
      request: new Request("http://time.test/team", {
        method: "POST",
        body: new URLSearchParams({
          intent: "approve-requests",
          requests: JSON.stringify(requests),
        }),
      }),
      params: {},
      context: contextOf(data, as),
    } as unknown as Parameters<typeof teamAction>[0]);
  const sent = async ({ id: workerId }: { id: string }, id: string) => {
    const found = await timeOff.ownTimeOff(workerId, id, today);
    return { id, workerId, shown: found!.shown };
  };
  const stateOf = async ({ id: workerId }: { id: string }, id: string) =>
    (await timeOff.ownTimeOff(workerId, id, today))?.timeOff.state;

  it("approves those ticked, of any Worker, each passing its own step", async () => {
    const olivers = await asked(oliver, "2026-09-01");
    const callums = await asked(callum, "2026-09-02");
    renderAt("/team?list=requests", data, asManager);
    const shown = await team();
    fireEvent.click(
      await shown.findByRole("checkbox", {
        name: "Choose Oliver Bennett, Annual leave, 1 Sep 2026",
      }),
    );
    fireEvent.click(
      shown.getByRole("checkbox", {
        name: "Choose Callum Reid, Annual leave, 2 Sep 2026",
      }),
    );
    fireEvent.click(shown.getByRole("button", { name: "Approve 2" }));

    expect(await findToast("status")).toHaveTextContent("Approved 2 requests");
    await waitFor(async () =>
      expect(await groups()).toEqual([
        ["Waiting for you 2", [oliver.name, callum.name]],
        ["Waiting for others 2", [sanne.name, oliver.name]],
      ]),
    );
    expect(await stateOf(oliver, olivers.id)).toBe("requested");
    expect(await stateOf(callum, callums.id)).toBe("approved");
    expect(shown.queryByRole("button", { name: /^Approve/ })).toBeNull();
  });

  it("approves the rest when one was passed or changed meanwhile, saying which wasn't, and whose", async () => {
    const first = await asked(oliver, "2026-09-08");
    const second = await asked(callum, "2026-09-09");
    const requests = [
      await sent(oliver, first.id),
      await sent(callum, second.id),
    ];
    await passedByPriya(oliver, first.id);

    expect(await post(requests)).toMatchObject({
      ok: true,
      undecided: [
        "Oliver Bennett: Annual leave, 8 Sep 2026 wasn’t decided. Priya Shah approved it meanwhile. It now waits for an HR manager.",
      ],
    });
    expect(await stateOf(callum, second.id)).toBe("approved");
  });

  it("never overrides, and says nothing of a request of a Worker they're no approver of", async () => {
    const one = await asked(hannah, "2026-09-15");
    const requests = [await sent(hannah, one.id)];

    for (const as of [asAdministrator, asManager]) {
      expect(await post(requests, as)).toMatchObject({
        undecided: ["One request wasn’t decided: it isn’t yours to decide."],
      });
    }
    expect(await stateOf(hannah, one.id)).toBe("requested");
  });

  it("approves leave for an Occasion only as it was shown", async () => {
    const one = await asked(callum, "2026-09-22", {
      typeId: bereavement.id,
      newOccasion: { date: "2026-06-01" },
    });
    const { occasionVersion } = (await timeOff.requestsWith([one.id]))[0]!;
    const request = await sent(callum, one.id);
    expect(
      await post([{ ...request, occasionVersion: occasionVersion! + 1 }]),
    ).toMatchObject({
      undecided: [
        "Callum Reid: Bereavement leave, 22 Sep 2026 wasn’t decided: what it’s for changed since you opened it. Check it and decide again.",
      ],
    });

    renderAt("/team?list=requests", data, asManager);
    const shown = await team();
    fireEvent.click(
      await shown.findByRole("checkbox", { name: /Bereavement leave/ }),
    );
    fireEvent.click(shown.getByRole("button", { name: "Approve 1" }));
    await waitFor(async () =>
      expect(await stateOf(callum, one.id)).toBe("approved"),
    );
  });

  it("refuses a form it can't read", async () => {
    await expect(post([])).rejects.toMatchObject({ init: { status: 400 } });
  });
});

describe("leave for an Arrival", () => {
  const birth = {
    kind: "birth",
    children: 1,
    expectedDate: "2026-10-12",
  } as const;
  const forBirth = () => ({ typeId: paternity.id, newArrival: birth });
  const cardOf = async (
    { id }: { id: string },
    as: Parameters<typeof renderAt>[2],
  ) => {
    renderAt(`/team/${id}/2026`, data, as);
    const toDecide = await screen.findByRole("region", { name: "To decide" });
    return within(toDecide).findByRole("article", { name: /^Leave for Birth/ });
  };

  it("says approving accepts the Arrival only where that would approve it, on its card", async () => {
    const first = await asked(oliver, "2026-10-12", forBirth());
    const { arrivalId } = (await timeOff.ownTimeOff(
      oliver.id,
      first.id,
      today,
    ))!.timeOff;
    await asked(oliver, "2026-10-19", {
      typeId: paternity.id,
      arrivalId: arrivalId!,
    });

    expect(await cardOf(oliver, asManager)).not.toHaveTextContent(
      "accepts the Arrival",
    );
    cleanup();

    await passedByPriya(oliver, first.id);
    const both = {
      ...seen,
      email: user.email,
      grants: on(
        [oliver],
        "can_approve_as_workforce_manager",
        "can_approve_as_hr_manager",
      ),
    };
    expect(await cardOf(oliver, both)).toHaveTextContent(
      "None of this Arrival’s Leave is Approved yet: approving some of it accepts the Arrival too",
    );
  });

  it("says so of several ticked only where approving one would approve it", async () => {
    await asked(callum, "2026-10-12", forBirth());
    renderAt("/team?list=requests", data, asManager);
    const shown = await team();
    const olivers = await shown.findByRole("checkbox", {
      name: /Oliver Bennett, Paternity leave/,
    });
    const says = /accepts the Arrival too/;

    fireEvent.click(olivers);
    expect(shown.getByRole("button", { name: "Approve 1" })).toBeVisible();
    expect(shown.queryByText(says)).toBeNull();

    fireEvent.click(
      shown.getByRole("checkbox", { name: /Callum Reid, Paternity leave/ }),
    );
    expect(shown.getByText(says)).toBeVisible();
  });
});
