import { describe, expect, it } from "vitest";

import { findWorker, searchWorkers, workers } from "./workers";

describe("workers", () => {
  it("have unique ULIDs", () => {
    const ids = workers.map((worker) => worker.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it("finds a worker by id", () => {
    expect(findWorker(workers[0].id)).toBe(workers[0]);
    expect(findWorker("nope")).toBeUndefined();
    expect(findWorker(undefined)).toBeUndefined();
  });

  it("searches names and roles, ignoring case", () => {
    expect(searchWorkers("CHEN").map((worker) => worker.name)).toEqual([
      "Alice Chen",
    ]);
    expect(searchWorkers("plumber").map((worker) => worker.name)).toEqual([
      "Chloe Martin",
      "Hamza Ali",
    ]);
    expect(searchWorkers("  ")).toEqual(workers);
    expect(searchWorkers("zzz")).toEqual([]);
  });
});
