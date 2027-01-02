import { payRunStatusStates } from "@poc/ui/patterns/pay-run-status-badge";
import { expect, it } from "vitest";

import { payRunStatuses } from "./pay-runs";

it("has every status in the shared badge, which shows one it doesn't know as `neutral`", () => {
  expect(new Set(Object.keys(payRunStatusStates))).toEqual(
    new Set(payRunStatuses),
  );
});
