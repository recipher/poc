import { CalendarIcon, UserCircleIcon } from "@heroicons/react/20/solid";
import { describe, expect, it } from "vitest";

import {
  apps,
  appSlugs,
  canSee,
  canUse,
  findApp,
  isVisible,
  findUnmigrated,
  notificationWorkflows,
  notifyingApps,
} from "./apps";

describe("apps", () => {
  it("lists the Apps in sidebar order", () => {
    expect(apps.map((app) => app.label)).toEqual([
      "Home",
      "Worker",
      "Account",
      "Holidays",
      "Access",
      "Service",
      "Inbox",
      "Settings",
    ]);
  });

  it("shows Holidays with the calendar icon", () => {
    expect(findApp("holidays")?.icon).toBe(CalendarIcon);
  });

  it("reaches Settings from the header, with the user icon", () => {
    const settings = findApp("settings");
    expect(settings).toMatchObject({
      label: "Settings",
      icon: UserCircleIcon,
      placement: "header",
    });
    expect(notifyingApps).not.toContain(settings);
  });
});

describe("appSlugs", () => {
  it("is every App's slug, the Inbox's included", () => {
    expect(appSlugs).toEqual([
      "home",
      "worker",
      "account",
      "holidays",
      "access",
      "service",
      "inbox",
      "settings",
    ]);
  });
});

describe("notifyingApps", () => {
  it("is the Apps Notifications come from, in sidebar order", () => {
    expect(notifyingApps.map((app) => app.slug)).toEqual([
      "worker",
      "account",
      "holidays",
    ]);
  });

  it("each have the Novu workflow their Notifications are triggered on", () => {
    expect(
      notifyingApps.map((app) => [app.slug, notificationWorkflows[app.slug]]),
    ).toEqual([
      ["worker", "worker-changed"],
      ["account", "account-changed"],
      ["holidays", "holidays-sync-finished"],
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

describe("findUnmigrated", () => {
  it("finds no Unmigrated Application for an App's slug, an unknown one or none", () => {
    expect(findUnmigrated("worker")).toBeUndefined();
    expect(findUnmigrated("nope")).toBeUndefined();
    expect(findUnmigrated(undefined)).toBeUndefined();
  });
});

describe("gated Apps", () => {
  it("are those FGA decides: Worker, Account, Holidays, Access and Service", () => {
    expect(
      apps.filter((app) => "gated" in app && app.gated).map((app) => app.slug),
    ).toEqual(["worker", "account", "holidays", "access", "service"]);
  });
});

describe("isVisible", () => {
  it("shows a gated App only when it's among the Apps the User sees", () => {
    expect(isVisible(findApp("worker")!, ["worker", "account"])).toBe(true);
    expect(isVisible(findApp("access")!, ["worker", "account"])).toBe(false);
  });

  it("always shows Home, Inbox and Settings", () => {
    for (const slug of ["home", "inbox", "settings"]) {
      expect(isVisible(findApp(slug)!, [])).toBe(true);
      expect(isVisible(findApp(slug)!, "unavailable")).toBe(true);
    }
  });

  it("shows no gated App while FGA is unavailable", () => {
    expect(isVisible(findApp("worker")!, "unavailable")).toBe(false);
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

  it("lets every User see the Inbox", () => {
    expect(canSee(findApp("inbox")!, [])).toBe(true);
    expect(canUse("inbox", [])).toBe(true);
  });

  it("lets every User see Settings", () => {
    expect(canSee(findApp("settings")!, [])).toBe(true);
    expect(canUse("settings", [])).toBe(true);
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

  it("lets an Administrator use Holidays, and no one else", () => {
    expect(canUse("holidays", ["administrator"])).toBe(true);
    expect(canUse("holidays", [])).toBe(false);
    expect(canUse("holidays", ["something-else"])).toBe(false);
  });
});
