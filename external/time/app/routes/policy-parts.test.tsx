import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
} from "../lib/policies";
import { dialog, grid, policyPages } from "../test/policy-page";
import { setUpDay } from "../test/set-up-day.ts";

// Each of a Type's dialogs saves its own part of the settings: what another
// Administrator changed of the rest, once this one had opened it, stands.

const { policies, open, offered } = await policyPages();
const { id: policyId } = await policies.defaultPolicy();

const yearly = (of: Partial<PerLeaveYear> = {}): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    unit: "days",
    allowance: 10,
    carryOver: noCarryOver,
    ...of,
  },
});
const steps = {
  countFrom: "reachedIn",
  list: [{ months: 12, allowance: 20 }],
} as const;
const schedulingRules = [
  { kind: "mostInOneBlock", length: { amount: 10, unit: "days" } },
] as const;
const byCase = (...names: string[]): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: {
      cases: names.map((name) => ({
        name,
        allowance: 3,
        deadline: null,
        mostBlocks: null,
      })),
    },
  },
});

/** Opens the dialog of the cell `cell` names of a new Type, offered as `was`. */
async function opened(name: string, was: TypeSettings, cell: string) {
  const { id } = await offered(name, was);
  open("/policies/default");
  const table = await grid("Default");
  fireEvent.click(
    await table.findByRole("button", { name: new RegExp(`^${name}${cell}: `) }),
  );
  return { id, form: await dialog() };
}
const save = async () => {
  fireEvent.click((await dialog()).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
};
const entry = async (typeId: string) =>
  (await policies.defaultPolicy()).entries[typeId];

describe("a Type's dialog saved after another Administrator changed the rest", () => {
  it.each([
    { name: "Stepped leave", cell: "’s Steps", own: { steps } },
    {
      name: "Ruled leave",
      cell: "’s Scheduling rules",
      own: { schedulingRules },
    },
    { name: "Protected leave", cell: "’s Protected days", own: {} },
  ])("keeps the change: $name", async ({ name, cell, own }) => {
    const { id } = await opened(name, yearly(own), cell);
    const changed = yearly({ ...own, allowance: 15, accrual: "monthly" });
    await policies.setPolicyType(policyId, id, changed, setUpDay);
    await save();
    expect(await entry(id)).toEqual(changed);
    cleanup();
  });

  it("keeps the change to its own row's settings, from the Type's own dialog", async () => {
    const { id, form } = await opened("Main leave", yearly(), "");
    await policies.setPolicyType(
      policyId,
      id,
      yearly({ steps, schedulingRules }),
      setUpDay,
    );
    fireEvent.click(form.getByRole("checkbox", { name: /^Needs approval/ }));
    await save();
    expect(await entry(id)).toMatchObject({
      approval: false,
      counting: { steps, schedulingRules },
    });
    cleanup();
  });

  it("keeps the Cases listed since, from the Type's own dialog, and the rest from theirs", async () => {
    const main = await opened("Case leave", byCase("Marriage"), "");
    await policies.setPolicyType(
      policyId,
      main.id,
      byCase("Moving house"),
      setUpDay,
    );
    fireEvent.click(
      main.form.getByRole("checkbox", { name: /^Needs approval/ }),
    );
    await save();
    const kept = { ...byCase("Moving house"), approval: false };
    expect(await entry(main.id)).toEqual(kept);
    cleanup();

    const row = await opened("Listed leave", byCase("Marriage"), "’s Cases");
    await policies.setPolicyType(
      policyId,
      row.id,
      {
        ...byCase("Marriage"),
        backdating: 7,
      },
      setUpDay,
    );
    await save();
    expect(await entry(row.id)).toEqual({
      ...byCase("Marriage"),
      backdating: 7,
    });
    cleanup();
  });

  it("is refused, saying so, where it no longer fits what the Type has become", async () => {
    const { id, form } = await opened(
      "Moved leave",
      yearly({ steps }),
      "’s Steps",
    );
    const now = yearly({ unit: "hours", allowance: 4800 });
    await policies.setPolicyType(policyId, id, now, setUpDay);
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(
      await form.findByText(
        "This Type’s settings have changed since you opened this: close it and open it again",
      ),
    ).toBeVisible();
    expect(await entry(id)).toEqual(now);
  });
});
