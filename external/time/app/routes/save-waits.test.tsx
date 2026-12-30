import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from "@testing-library/react";
import { data } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settled } from "../lib/dialog-form";
import { noCarryOver, type TypeSettings, unlimited } from "../lib/policies";
import { dialog, grid, policyPages } from "../test/policy-page";
import { chosen, setHere, setupPage } from "../test/policy-setup";
import { setUpDay } from "../test/set-up-day";
import { chooseOption } from "../test/select";

// A Type's dialog saves nothing until the warning its change needs has come.

const { policies, open, offered, addedPolicy, addedWorker, archiveSeeded } =
  await policyPages();

const monthly = {
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    allowance: 20,
    accrual: "monthly",
    carryOver: {
      ...noCarryOver,
      tiers: [{ cap: unlimited, expiryMonths: 12 }],
    },
  },
} as const satisfies TypeSettings;
const upfront = {
  ...monthly,
  counting: { ...monthly.counting, accrual: "upfront" },
} as const satisfies TypeSettings;

type Form = Awaited<ReturnType<typeof dialog>>;

const label = "Can be taken";
const nextYear = "From the next Leave year";
const workingOut = /^Working out /;
const buttons = ["Save", "Use Default", "Withdraw in Sweden"];

const waits = (form: Form, names: readonly string[] = buttons) => {
  for (const name of names) {
    expect(form.getByRole("button", { name })).toBeDisabled();
  }
  expect(form.getAllByText(workingOut)[0]).toBeVisible();
};
const isReady = (form: Form, names: readonly string[] = buttons) => {
  for (const name of names) {
    expect(form.getByRole("button", { name })).toBeEnabled();
  }
  expect(form.queryByText(workingOut)).toBeNull();
};
const ready = (form: Form) => waitFor(() => isReady(form));
const allowance = (form: Form) =>
  form.getByRole("spinbutton", { name: /^Allowance/ });
const typeAllowance = (form: Form, value: string) =>
  fireEvent.change(allowance(form), { target: { value } });

/** Before any later event, a press included, could come. */
const soon = () => act(async () => {});

let made = 0;
let typeId: string;

/**
 * Sweden's dialog of a Type the Default offers as `settings`, which Sweden
 * says the same of unless told otherwise.
 */
async function opened(
  settings: TypeSettings = monthly,
  here: TypeSettings = settings,
) {
  const name = `Semester ${++made}`;
  typeId = (await offered(name, settings)).id;
  const set = await policies.setPolicyType(sweden, typeId, here, setUpDay);
  expect(set.ok).toBe(true);
  open("/policies/SE");
  fireEvent.click(
    await (
      await grid("Sweden")
    ).findByRole("button", { name: new RegExp(`^${name}: `) }),
  );
  return dialog();
}
const stored = async () =>
  (await policies.policyAt({ country: "SE", region: null, accountId: null }))
    ?.entries[typeId];

/** Holds each answer to a question back until it's let go, in turn. */
function held(question: "entitlementEffects" | "countingEffects") {
  const answers: (() => void)[] = [];
  const asIs = policies[question].bind(policies) as (
    ...args: unknown[]
  ) => Promise<never>;
  vi.spyOn(policies, question).mockImplementation(
    async (...args: unknown[]) => {
      await new Promise<void>((resolve) => answers.push(resolve));
      return asIs(...args);
    },
  );
  return {
    asked: () => answers.length,
    letGo: () => answers.splice(0).forEach((answer) => answer()),
  };
}

let sweden: string;

beforeEach(async () => {
  if (made > 0) return;
  await archiveSeeded();
  await addedWorker("SE", "Astrid Lind");
  sweden = (await addedPolicy("SE")).id;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("a Type's dialog, whose change needs a warning", () => {
  it("doesn't save when Save is pressed at once, and does once the warning shows", async () => {
    const form = await opened();
    await ready(form);

    await chooseOption(form, label, nextYear);
    waits(form);
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(
      await form.findByRole("note", { name: /^If you save/ }),
    ).toHaveTextContent("the Balance of Astrid Lind changes");
    isReady(form);
    expect(await stored()).toEqual(monthly);
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await stored()).toMatchObject({
      counting: { canBeTaken: "nextYear" },
    });
  });

  it("has its buttons wait as it opens, where handing back or withdrawing needs one", async () => {
    const form = await opened(monthly, {
      ...monthly,
      counting: { ...monthly.counting, canBeTaken: "nextYear" },
    });
    waits(form);

    expect(
      await form.findByRole("note", {
        name: /^If you choose “Use Default”/,
      }),
    ).toHaveTextContent("Astrid Lind");
    isReady(form);
  });

  it("doesn't save when it's sent with Enter either", async () => {
    const form = await opened();
    await ready(form);
    const save = vi.spyOn(policies, "setPolicyType");

    await chooseOption(form, label, nextYear);
    fireEvent.submit(form.getByRole("form"));
    await ready(form);

    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it.each([
    [
      "what leavers get",
      (form: Form) =>
        chooseOption(
          form,
          "Give leavers the whole last Leave year",
          "From the first Leave year",
        ),
    ],
    [
      "the Unit",
      async (form: Form) => {
        fireEvent.click(form.getByRole("radio", { name: /^Calendar days/ }));
      },
    ],
    [
      "how it's counted",
      async (form: Form) => {
        fireEvent.click(form.getByRole("radio", { name: /^Per Occasion/ }));
      },
    ],
  ])("waits as %s changes", async (_, changes) => {
    const form = await opened(upfront);
    isReady(form);

    await changes(form);

    waits(form);
    await ready(form);
  });

  it("waits as which days count changes", async () => {
    const form = await opened({
      ...upfront,
      counting: {
        ...upfront.counting,
        unit: "calendarDays",
        carryOver: noCarryOver,
      },
    });
    await ready(form);

    fireEvent.click(form.getByRole("radio", { name: /weekly rest day/ }));

    waits(form);
    await ready(form);
  });

  it("waits to list its Cases, and is as it was typed once it can", async () => {
    const form = await opened(upfront);
    const next = "Next: list the Cases";
    fireEvent.click(form.getByRole("radio", { name: /^Per Occasion/ }));
    fireEvent.click(form.getByRole("radio", { name: /^A list of Cases/ }));

    waits(form, [next]);
    fireEvent.submit(form.getByRole("form"));
    expect(form.queryByLabelText("Case’s name")).toBeNull();

    await waitFor(() => isReady(form, [next]));
    fireEvent.click(form.getByRole("button", { name: next }));
    expect(await form.findByLabelText("Case’s name")).toBeVisible();
  });

  it.each([
    ["nothing needs one", upfront],
    ["only handing back and withdrawing do", monthly],
    [
      "it's in calendar days already",
      {
        ...upfront,
        counting: {
          ...upfront.counting,
          unit: "calendarDays",
          carryOver: noCarryOver,
        },
      },
    ],
  ] as const)(
    "never waits for an edit that needs none, where %s",
    async (_, settings) => {
      const form = await opened(settings);
      await ready(form);
      const asked = vi.spyOn(policies, "entitlementEffects");
      typeAllowance(form, "25");
      isReady(form);
      await new Promise((resolve) => setTimeout(resolve, settled + 200));
      isReady(form);
      expect(asked).not.toHaveBeenCalled();
    },
  );

  it("waits again as a field its warning is about changes, whichever part of the form keeps it", async () => {
    const form = await opened();
    await chooseOption(form, label, nextYear);
    await ready(form);

    typeAllowance(form, "25");
    waits(form);
    await ready(form);
    expect(allowance(form)).toHaveValue(25);

    // Nothing's warned of whether it needs approval.
    fireEvent.click(form.getByRole("checkbox", { name: /^Needs approval/ }));
    await soon();
    isReady(form);

    // Its fields render apart from the form.
    await chooseOption(form, "Carried days last", "For good");
    await soon();
    waits(form);
    await ready(form);
  });

  it("isn't released for one edit by the answer to an earlier one", async () => {
    const form = await opened();
    await ready(form);
    const answers = held("entitlementEffects");
    await chooseOption(form, label, nextYear);
    await waitFor(() => expect(answers.asked()).toBe(1));

    typeAllowance(form, "25");
    answers.letGo();
    await new Promise((resolve) => setTimeout(resolve, 200));
    waits(form);

    await waitFor(() => {
      answers.letGo();
      isReady(form);
    });
    expect(form.getByRole("note", { name: /^If you save/ })).toHaveTextContent(
      "Astrid Lind",
    );
  });

  it("waits as long as one of its two warnings is still worked out", async () => {
    const form = await opened(upfront);
    const answers = held("countingEffects");
    fireEvent.click(form.getByRole("radio", { name: /^Per Occasion/ }));
    fireEvent.click(form.getByRole("radio", { name: /^Calendar days/ }));
    await waitFor(() => expect(answers.asked()).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, settled + 600));
    waits(form);

    answers.letGo();
    await ready(form);
  });

  it.each([
    ["entitlementEffects", "refused", () => data(null, { status: 400 })],
    ["entitlementEffects", "failed", () => new TypeError("Failed to fetch")],
    ["countingEffects", "refused", () => data(null, { status: 400 })],
    ["countingEffects", "failed", () => new TypeError("Failed to fetch")],
  ] as const)(
    "can be saved, as it was typed, where asking for %s is %s",
    async (question, _, error) => {
      const switches = question === "entitlementEffects";
      const form = await opened(switches ? monthly : upfront);
      await ready(form);
      typeAllowance(form, "25");
      await ready(form);
      const asked = vi
        .spyOn(policies, question)
        .mockImplementation(async () => {
          throw error();
        });

      if (switches) await chooseOption(form, label, nextYear);
      else {
        fireEvent.click(form.getByRole("radio", { name: /^Per Occasion/ }));
        typeAllowance(form, "7");
      }
      waits(form);
      await ready(form);

      expect(asked).toHaveBeenCalled();
      expect(allowance(form)).toHaveValue(switches ? 25 : 7);
      expect(form.queryByRole("note")).toBeNull();
      fireEvent.click(form.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(await stored()).toMatchObject({
        counting: switches
          ? { allowance: 25, canBeTaken: "nextYear" }
          : { per: "occasion", gives: { allowance: 7 } },
      });
    },
  );

  it("doesn't hold up setting a Policy up, where adding it waits instead", async () => {
    const name = `Semester ${++made}`;
    await offered(name, monthly);
    open("/policies/set-up/NO");
    const page = await setupPage();
    const setting = await setHere(page, name);

    await chooseOption(setting, label, nextYear);

    expect(setting.getByText(workingOut)).toBeVisible();
    fireEvent.click(page.getByRole("button", { name: /^Review / }));
    expect(await chosen(page, "Review")).toBeDefined();
  });
});
