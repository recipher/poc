import { describe, expect, it } from "vitest";

import { apps, canSee, findApp } from "./apps";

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

describe("canSee", () => {
  it("lets an Administrator see Admin, and no one else", () => {
    const admin = findApp("admin")!;

    expect(canSee(admin, ["administrator"])).toBe(true);
    expect(canSee(admin, [])).toBe(false);
    expect(canSee(admin, ["something-else"])).toBe(false);
  });

  it("lets everyone see an App with no role", () => {
    expect(canSee(findApp("worker")!, [])).toBe(true);
  });
});
