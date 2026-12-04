import { describe, expect, it } from "vitest";

import { apps, findApp } from "./apps";

describe("apps", () => {
  it("lists the Apps in sidebar order", () => {
    expect(apps.map((app) => app.label)).toEqual([
      "Home",
      "Worker",
      "Account",
      "Admin",
    ]);
  });
});

describe("findApp", () => {
  it("finds an app by slug", () => {
    expect(findApp("worker")?.label).toBe("Worker");
  });

  it("finds nothing for an unknown or missing slug", () => {
    expect(findApp("nope")).toBeUndefined();
    expect(findApp(undefined)).toBeUndefined();
  });
});
