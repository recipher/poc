import { describe, expect, it } from "vitest";

import { eventPattern } from "./event-pattern";

describe("a subscriber's event pattern", () => {
  it("takes every Event from its sources", () => {
    expect(eventPattern({ sources: ["poc.worker", "poc.account"] })).toEqual({
      source: ["poc.worker", "poc.account"],
    });
  });

  it("takes only the detail-types it names, from any of its sources", () => {
    expect(
      eventPattern({
        sources: ["poc.worker", "poc.account"],
        detailTypes: ["Email change requested"],
      }),
    ).toEqual({
      "detail-type": ["Email change requested"],
      source: ["poc.worker", "poc.account"],
    });
  });

  it("takes only the detail-types it names for a source, and everything from the rest", () => {
    expect(
      eventPattern({
        sources: ["poc.worker", "poc.holidays", "poc.settings"],
        detailTypesOf: { "poc.holidays": ["Sync finished"] },
      }),
    ).toEqual({
      $or: [
        { source: ["poc.worker", "poc.settings"] },
        { "detail-type": ["Sync finished"], source: ["poc.holidays"] },
      ],
    });
  });

  it("refuses to narrow a source it doesn't take", () => {
    expect(() =>
      eventPattern({
        sources: ["poc.worker"],
        detailTypesOf: { "poc.holidays": ["Sync finished"] },
      }),
    ).toThrow(/poc\.holidays/);
  });
});
