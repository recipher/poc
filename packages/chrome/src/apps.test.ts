import { describe, expect, it } from "vitest";

import { apps, canSee, canUse, findApp } from "./apps";

describe("apps", () => {
  it("lists the Apps in sidebar order", () => {
    expect(apps.map((app) => app.label)).toEqual([
      "Home",
      "Worker",
      "Account",
      "Access",
      "Service",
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
  it("lets an Administrator see Access, and no one else", () => {
    const access = findApp("access")!;

    expect(canSee(access, ["administrator"])).toBe(true);
    expect(canSee(access, [])).toBe(false);
    expect(canSee(access, ["something-else"])).toBe(false);
  });

  it("lets an Administrator see Service, and no one else", () => {
    const service = findApp("service")!;

    expect(canSee(service, ["administrator"])).toBe(true);
    expect(canSee(service, [])).toBe(false);
    expect(canSee(service, ["something-else"])).toBe(false);
  });

  it("lets everyone see an App with no role", () => {
    expect(canSee(findApp("worker")!, [])).toBe(true);
  });
});

describe("canUse", () => {
  it("lets an Administrator use Service and Access, and no one else", () => {
    expect(canUse("service", ["administrator"])).toBe(true);
    expect(canUse("access", ["administrator"])).toBe(true);
    expect(canUse("service", [])).toBe(false);
    expect(canUse("access", ["something-else"])).toBe(false);
  });

  it("lets everyone use an App with no role", () => {
    expect(canUse("worker", [])).toBe(true);
  });
});
