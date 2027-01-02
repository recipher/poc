import {
  CalendarIcon,
  ClipboardDocumentCheckIcon,
  ClockIcon,
  CurrencyDollarIcon,
  FolderArrowDownIcon,
  GlobeEuropeAfricaIcon,
  ReceiptPercentIcon,
  UserCircleIcon,
} from "@heroicons/react/20/solid";
import { describe, expect, expectTypeOf, it } from "vitest";

import {
  apps,
  appSlugs,
  appLabel,
  findApp,
  isVisible,
  findUnmigrated,
  notificationWorkflows,
  notifyingApps,
  toolApps,
  type UnmigratedApplication,
  unmigratedApplications,
  type UnmigratedSlug,
  type VisibleApps,
} from "./apps";

describe("apps", () => {
  it("lists the Apps in sidebar order", () => {
    expect(apps.map((app) => app.label)).toEqual([
      "Home",
      "Worker",
      "Time",
      "Expenses",
      "Account",
      "Payroll",
      "Files",
      "Holidays",
      "Legal Entities",
      "Track",
      "Access",
      "Service",
      "Inbox",
      "Settings",
    ]);
  });

  it("shows Holidays with the globe icon", () => {
    expect(findApp("holidays")?.icon).toBe(GlobeEuropeAfricaIcon);
  });

  it("shows Entities after Holidays, gated, with the calendar icon, an Inbox folder and its Tools", () => {
    const entities = findApp("entities");
    expect(entities).toEqual({
      slug: "entities",
      label: "Legal Entities",
      icon: CalendarIcon,
      gated: true,
      notifies: true,
      tools: true,
    });
    expect(notifyingApps).toContain(entities);
  });

  it("shows Track after Legal Entities, gated, with the clipboard icon, its Tools and no Inbox folder", () => {
    const track = findApp("track");
    expect(track).toEqual({
      slug: "track",
      label: "Track",
      icon: ClipboardDocumentCheckIcon,
      gated: true,
      tools: true,
    });
    expect(notifyingApps).not.toContain(track);
  });

  it("shows Time after Worker, gated, with the clock icon, an Inbox folder and Tools for the Assistant", () => {
    const time = findApp("time");
    expect(time).toEqual({
      slug: "time",
      label: "Time",
      icon: ClockIcon,
      gated: true,
      notifies: true,
      tools: true,
    });
    expect(notifyingApps).toContain(time);
  });

  it("shows Files after Account, gated, with the folder icon, an Inbox folder and its Tools", () => {
    const files = findApp("files");
    expect(files).toEqual({
      slug: "files",
      label: "Files",
      icon: FolderArrowDownIcon,
      gated: true,
      notifies: true,
      tools: true,
    });
    expect(notifyingApps).toContain(files);
  });

  it("shows Expenses after Time, gated, with the receipt icon, no Inbox folder and no Tools yet", () => {
    const expenses = findApp("expenses");
    expect(expenses).toEqual({
      slug: "expenses",
      label: "Expenses",
      icon: ReceiptPercentIcon,
      gated: true,
    });
    expect(notifyingApps).not.toContain(expenses);
    expect(toolApps).not.toContain("expenses");
  });

  it("shows Payroll after Account, gated, with the dollar icon, no Inbox folder and no Tools yet", () => {
    const payroll = findApp("payroll");
    expect(payroll).toEqual({
      slug: "payroll",
      label: "Payroll",
      icon: CurrencyDollarIcon,
      gated: true,
    });
    expect(notifyingApps).not.toContain(payroll);
    expect(toolApps).not.toContain("payroll");
  });

  it("reaches Settings from the Shell header, with the user icon", () => {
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
      "time",
      "expenses",
      "account",
      "payroll",
      "files",
      "holidays",
      "entities",
      "track",
      "access",
      "service",
      "inbox",
      "settings",
    ]);
  });
});

describe("toolApps", () => {
  it("lists the Apps that offer the Assistant Tools", () => {
    expect(toolApps).toEqual([
      "worker",
      "time",
      "account",
      "files",
      "holidays",
      "entities",
      "track",
    ]);
  });
});

describe("notifyingApps", () => {
  it("is the Apps Notifications come from, in sidebar order", () => {
    expect(notifyingApps.map((app) => app.slug)).toEqual([
      "worker",
      "time",
      "account",
      "files",
      "holidays",
      "entities",
    ]);
  });

  it("each have the Novu workflow their Notifications are triggered on", () => {
    expect(
      notifyingApps.map((app) => [app.slug, notificationWorkflows[app.slug]]),
    ).toEqual([
      ["worker", "worker-changed"],
      ["time", "time-off"],
      ["account", "account-changed"],
      ["files", "files-changed"],
      ["holidays", "holidays-sync-finished"],
      ["entities", "entities-changed"],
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

describe("appLabel", () => {
  it("names an App by its label", () => {
    expect(appLabel("entities")).toBe("Legal Entities");
  });

  it("falls back to the slug for an unknown App", () => {
    expect(appLabel("nope")).toBe("nope");
  });
});

describe("findUnmigrated", () => {
  it("finds no Unmigrated Application for an App's slug, an unknown one or none", () => {
    expect(findUnmigrated("worker")).toBeUndefined();
    expect(findUnmigrated("nope")).toBeUndefined();
    expect(findUnmigrated(undefined)).toBeUndefined();
  });
});

describe("unmigratedApplications", () => {
  it("lists none, since Payroll's Admission", () => {
    expect(unmigratedApplications).toEqual([]);
    expect(findUnmigrated("payroll")).toBeUndefined();
  });

  // The `@ts-expect-error` line is the test: `npm run typecheck` fails if it
  // compiles.
  it("knows each by its slug, so the slugs a User sees are checked", () => {
    expectTypeOf<UnmigratedSlug>().toEqualTypeOf<never>();
    const seen: VisibleApps = ["worker", "payroll"];
    // @ts-expect-error: no App or Unmigrated Application is "payrol".
    const misspelt: VisibleApps = ["payrol"];
    expect([seen, misspelt]).toHaveLength(2);
  });

  it("takes no App's slug, so each stays reserved until its Admission", () => {
    for (const application of unmigratedApplications) {
      expect(appSlugs).not.toContain(application.slug);
    }
  });

  it("each follow an App with an entry in the sidebar", () => {
    for (const application of unmigratedApplications) {
      expect(findApp(application.after)).toBeDefined();
      expect(findApp(application.after)).not.toMatchObject({
        placement: "header",
      });
    }
  });
});

describe("gated Apps", () => {
  it("are those FGA decides: Worker, Time, Expenses, Account, Payroll, Files, Holidays, Entities, Track, Access and Service", () => {
    expect(
      apps.filter((app) => "gated" in app && app.gated).map((app) => app.slug),
    ).toEqual([
      "worker",
      "time",
      "expenses",
      "account",
      "payroll",
      "files",
      "holidays",
      "entities",
      "track",
      "access",
      "service",
    ]);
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

  describe("for an Unmigrated Application", () => {
    // Stand-ins, as none is listed.
    const pensions = "pensions" as UnmigratedSlug;
    const ungated: UnmigratedApplication = {
      slug: pensions,
      label: "Pensions",
      icon: () => null,
      after: "account",
    };
    const gated: UnmigratedApplication = { ...ungated, gated: true };

    it("shows a gated one only when it's among those the User sees", () => {
      expect(isVisible(gated, ["worker", pensions])).toBe(true);
      expect(isVisible(gated, ["worker", "account"])).toBe(false);
      expect(isVisible(gated, "unavailable")).toBe(false);
    });

    it("always shows one that isn't gated", () => {
      expect(isVisible(ungated, [])).toBe(true);
      expect(isVisible(ungated, "unavailable")).toBe(true);
    });
  });
});
