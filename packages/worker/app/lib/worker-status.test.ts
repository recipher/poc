import { workerStatusStates } from "@poc/ui/patterns/worker-status-badge";
import { expect, it } from "vitest";

import { workerStatuses } from "../../db/values.ts";

it("has every status in the shared badge, which shows one it doesn't know as `neutral`", () => {
  expect(Object.keys(workerStatusStates).toSorted()).toEqual(
    [...workerStatuses].toSorted(),
  );
});
