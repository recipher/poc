import { describe, expect, it } from "vitest";

import { hiddenBetween, notReachedBy, type SetTypes } from "./hidden-types.ts";

const sick = { id: "sick", name: "Sick leave" };
const annual = { id: "annual", name: "Annual leave" };

const policy = (
  id: string,
  [country, region, accountId]: [string | null, string | null, string | null],
  types: SetTypes["types"],
  accountArchived = false,
) => ({ id, country, region, accountId, types, accountArchived });

const california = policy("california", ["US", "US-CA", null], [sick]);
const texas = policy("texas", ["US", "US-TX", null], [annual]);
const acme = policy("acme", ["US", null, "acme"], [annual, sick]);
const listed = [
  policy("default", [null, null, null], [annual, sick]),
  policy("usa", ["US", null, null], [annual, sick]),
  acme,
  policy("cobalt", ["US", null, "cobalt"], []),
  policy("archived", ["US", null, "gone"], [sick], true),
  policy("elsewhere", ["CA", null, "acme"], [sick]),
  california,
  texas,
];

describe("the Accounts a Region Policy doesn't reach", () => {
  it("are those with a Policy for its whole Country that sets a Type, an Archived one's aside", () => {
    expect(notReachedBy(listed, california)).toEqual([acme]);
  });
});

describe("the Types hidden between an Account Policy and its Country's Region Policies", () => {
  it("are those both set, said on either's side", () => {
    expect(hiddenBetween(listed, california)).toEqual([
      { policy: acme, types: [sick] },
    ]);
    expect(hiddenBetween(listed, acme)).toEqual([
      { policy: california, types: [sick] },
      { policy: texas, types: [annual] },
    ]);
  });

  it("are none for a Policy at any other layer, or an Archived Account's", () => {
    for (const other of listed) {
      if ([california, texas, acme].some(({ id }) => id === other.id)) continue;
      expect(hiddenBetween(listed, other), other.id).toEqual([]);
    }
  });
});
