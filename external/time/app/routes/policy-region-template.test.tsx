import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { policyPages } from "../test/policy-page";
import { press } from "../test/press";
import { contextOf, location } from "../test/render";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";
import { action } from "./policy";

// Starting a Region Policy from its Region's template, and comparing it with
// it (ADR 0120). The cases run in order: California's is adopted by one,
// and compared by those after it.

const { data, alice, policies, open } = await policyPages();
const california = "/policies/US/regions/US-CA";

/** Opens Add a Policy, picks the State `state` and maybe an Account, and sets it up. */
async function setUp(state: string, account?: string) {
  open("/policies");
  fireEvent.click(await screen.findByRole("button", { name: "Add a Policy" }));
  const form = within(await screen.findByRole("dialog"));
  await chooseOption(form, "Country", "United States");
  await chooseOption(form, "State", state);
  if (account) await chooseOption(form, "Account", account);
  fireEvent.click(form.getByRole("button", { name: "Set it up…" }));
  return within(await screen.findByRole("dialog", { name: /^Set up the/ }));
}

describe("starting a Region Policy from its template", () => {
  it("isn't offered for a Region with none, nor to an Account for one with one", async () => {
    for (const [state, account] of [
      ["Wyoming"],
      ["California", "Acme Construction"],
    ] as const) {
      const wizard = await setUp(state, account);
      await press(wizard, "Review");
      await wizard.findByText(/^It reaches/);
      await press(wizard, "Start");
      expect(wizard.queryByRole("radio", { name: /template/ })).toBeNull();
      cleanup();
    }
  });

  it("shows its sources, what it can't hold, what to do for each Worker, and what it leaves to its Country", async () => {
    const wizard = await setUp("California");
    fireEvent.click(
      await wizard.findByRole("radio", { name: /^California’s template/ }),
    );

    expect(
      wizard.getByText(/^Nobody has reviewed this legally/),
    ).toBeInTheDocument();
    const list = (name: string) => within(wizard.getByRole("list", { name }));
    expect(list("Sources").getAllByRole("listitem")[0]).toHaveTextContent(
      /Labor Code.*checked 28 Dec 2026/,
    );
    expect(
      list("What the Policy can’t hold").getByText(
        /^Family care and medical leave/,
      ),
    ).toBeInTheDocument();
    expect(
      list("What to do for each Worker").getByText(/longer than 8 hours/),
    ).toBeInTheDocument();
    expect(
      list("What to know of its Types").getByText(/hour for every 30 worked/),
    ).toBeInTheDocument();
    expect(
      wizard.getByText(
        /leaves Annual leave and Marriage leave as the layers above have them/,
      ),
    ).toBeInTheDocument();
    expect(wizard.getByText("4 changes")).toBeInTheDocument();

    await press(wizard, "Review");
    await press(wizard, "Add Policy");
    await waitFor(() => expect(location()).toBe(california));
    expect(
      await policies.policyAt({
        country: "US",
        region: "US-CA",
        accountId: null,
      }),
    ).toMatchObject({
      template: { code: "US-CA", version: 2 },
    });
  });

  it("says in the Policy's Changes which template it was adopted from", async () => {
    open(`${california}?view=changes`);
    expect(
      await screen.findByText("California’s template, version 2"),
    ).toBeInTheDocument();
  });

  it.each([
    ["another Region's", "US-CA", "US-NY", 1],
    ["its Country's", "CL", "CL-RM", 1],
    ["a version there isn't", "US-CA", "US-CA", 3],
  ])("refuses %s template", async (_, code, region, version) => {
    const country = region.slice(0, 2);
    const form = new FormData();
    form.set("intent", "add-policy");
    form.set(
      "setup",
      JSON.stringify({
        leaveYear: null,
        holidays: null,
        timesheet: null,
        entries: {},
        inheritedUnits: {},
        template: { code, version },
      }),
    );
    const answered = await action({
      request: new Request(
        `http://time.test/policies/${country}/regions/${region}`,
        { method: "POST", body: form },
      ),
      params: { country, region },
      context: contextOf(data, { email: alice.email, policies }),
    } as unknown as Parameters<typeof action>[0]);

    expect(answered).toMatchObject({
      data: {
        errors: { form: expect.stringMatching(/^That template isn’t there/) },
      },
    });
  });
});

describe("comparing a Region Policy with its Region's template", () => {
  const view = "?view=template";

  it("says nothing differs from one adopted as it is, whatever its Country's sets", async () => {
    const marriage = await policies.addType({
      name: "Marriage leave",
      family: "leave",
    });
    if (!marriage.ok) throw new Error("The Type was refused");
    const { id } = (await policies.policyAt({
      country: "US",
      region: null,
      accountId: null,
    }))!;
    await policies.setPolicyType(
      id,
      marriage.value.id,
      {
        approval: true,
        backdating: "none",
        counting: { per: "none" },
      },
      setUpDay,
    );

    open(california);
    fireEvent.click(await screen.findByRole("link", { name: "Template" }));

    expect(
      await screen.findByText("Nothing differs from California’s template."),
    ).toBeInTheDocument();
  });

  it("shows a Type handed back to its Country as left out", async () => {
    const { id } = (await policies.policyAt({
      country: "US",
      region: "US-CA",
      accountId: null,
    }))!;
    const bereavement = (await policies.listTypes()).find(
      ({ name }) => name === "Bereavement leave",
    )!;
    await policies.clearPolicyType(id, bereavement.id, setUpDay);

    open(california + view);

    const table = within(
      await screen.findByRole("table", {
        name: "How California differs from its template",
      }),
    );
    expect(
      table.getByRole("row", { name: /^Bereavement leave left out/ }),
    ).toBeInTheDocument();
  });

  it("isn't offered to a Region with none, though its Country has one", async () => {
    await policies.addPolicy({
      country: "US",
      region: "US-WY",
      accountId: null,
    });
    open(`/policies/US/regions/US-WY${view}`);
    expect(
      await screen.findByRole("table", { name: /Wyoming Policy$/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Template" })).toBeNull();
  });
});
