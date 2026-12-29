import { describe, expect, it } from "vitest";

import {
  isLeaveWarningMessage,
  isLocationMessage,
  isNavigateMessage,
  isReportRequest,
  isSignInRequired,
  isSignOutRequired,
  isThemeMessage,
  isTypedMessage,
  leaveWarningMessage,
  locationMessage,
  navigateMessage,
  reportRequest,
  signInRequired,
  signInUrl,
  signOutRequired,
  themeMessage,
} from "./message";

describe("isTypedMessage", () => {
  it("accepts an object with a string type, of any type", () => {
    expect(isTypedMessage({ type: "poc:location" })).toBe(true);
    expect(isTypedMessage({ type: "poc:added-later", extra: 1 })).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isTypedMessage(null)).toBe(false);
    expect(isTypedMessage("poc:location")).toBe(false);
    expect(isTypedMessage({})).toBe(false);
    expect(isTypedMessage({ type: 42 })).toBe(false);
  });
});

describe("locationMessage", () => {
  it("captures the location and title", () => {
    expect(
      locationMessage(
        { pathname: "/jobs/42", search: "?x=1", hash: "#notes" },
        "Job 42",
      ),
    ).toEqual({
      type: "poc:location",
      path: "/jobs/42",
      search: "?x=1",
      hash: "#notes",
      title: "Job 42",
    });
  });
});

describe("isLocationMessage", () => {
  const message = locationMessage(
    { pathname: "/", search: "", hash: "" },
    "Home",
  );

  it("accepts a location message", () => {
    expect(isLocationMessage(message)).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isLocationMessage(null)).toBe(false);
    expect(isLocationMessage("poc:location")).toBe(false);
    expect(isLocationMessage({ ...message, type: "other" })).toBe(false);
    expect(isLocationMessage({ ...message, path: 42 })).toBe(false);
  });
});

describe("signInRequired", () => {
  it("carries whose sign-in failed and the Location to come back to", () => {
    expect(
      signInRequired("app", "https://worker.example/jobs/42?x=1#notes"),
    ).toEqual({
      type: "poc:sign-in-required",
      client: "app",
      path: "/jobs/42",
      search: "?x=1",
    });
  });
});

describe("isSignInRequired", () => {
  const message = signInRequired("shell", "https://shell.example/worker");

  it("accepts a sign-in request from either client", () => {
    expect(isSignInRequired(message)).toBe(true);
    expect(isSignInRequired({ ...message, client: "app" })).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isSignInRequired(null)).toBe(false);
    expect(isSignInRequired("poc:sign-in-required")).toBe(false);
    expect(isSignInRequired({ ...message, type: "poc:location" })).toBe(false);
    expect(isSignInRequired({ ...message, client: "other" })).toBe(false);
    expect(isSignInRequired({ ...message, path: 42 })).toBe(false);
    expect(isSignInRequired({ ...message, search: undefined })).toBe(false);
  });
});

describe("isSignOutRequired", () => {
  it("accepts a sign-out request", () => {
    expect(isSignOutRequired(signOutRequired)).toBe(true);
    expect(isSignOutRequired({ type: "poc:sign-out-required" })).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isSignOutRequired(null)).toBe(false);
    expect(isSignOutRequired("poc:sign-out-required")).toBe(false);
    expect(isSignOutRequired({ type: "poc:sign-in-required" })).toBe(false);
  });
});

describe("themeMessage", () => {
  it("carries the chosen theme, or null to follow the system", () => {
    expect(themeMessage("dark")).toEqual({ type: "poc:theme", theme: "dark" });
    expect(themeMessage(null)).toEqual({ type: "poc:theme", theme: null });
  });
});

describe("isThemeMessage", () => {
  it("accepts a theme message for either theme or the system", () => {
    expect(isThemeMessage({ type: "poc:theme", theme: "light" })).toBe(true);
    expect(isThemeMessage({ type: "poc:theme", theme: "dark" })).toBe(true);
    expect(isThemeMessage({ type: "poc:theme", theme: null })).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isThemeMessage(null)).toBe(false);
    expect(isThemeMessage("poc:theme")).toBe(false);
    expect(isThemeMessage({ type: "poc:location", theme: "dark" })).toBe(false);
    expect(isThemeMessage({ type: "poc:theme" })).toBe(false);
    expect(isThemeMessage({ type: "poc:theme", theme: "blue" })).toBe(false);
    expect(isThemeMessage({ type: "poc:theme", theme: true })).toBe(false);
  });
});

describe("signInUrl", () => {
  it("signs in at a package's origin, coming back to an encoded returnTo", () => {
    expect(
      signInUrl("https://shell.example", "https://access.example/users?q=a b"),
    ).toBe(
      "https://shell.example/auth/login?returnTo=https%3A%2F%2Faccess.example%2Fusers%3Fq%3Da%20b",
    );
  });

  it("signs in at this package's own origin given none", () => {
    expect(signInUrl("", "/jobs")).toBe("/auth/login?returnTo=%2Fjobs");
  });
});

describe("navigateMessage", () => {
  it("asks the Shell to show a Location in another App", () => {
    expect(navigateMessage("account", "/accounts/7?tab=notes#top")).toEqual({
      type: "poc:navigate",
      slug: "account",
      path: "/accounts/7",
      search: "?tab=notes",
      hash: "#top",
    });
  });

  it("asks for the App's root", () => {
    expect(navigateMessage("worker", "/")).toEqual({
      type: "poc:navigate",
      slug: "worker",
      path: "/",
      search: "",
      hash: "",
    });
  });
});

describe("isNavigateMessage", () => {
  const valid = {
    type: "poc:navigate",
    slug: "worker",
    path: "/jobs/42",
    search: "?x=1",
    hash: "#notes",
  };

  it("accepts a Navigation request", () => {
    expect(isNavigateMessage(valid)).toBe(true);
    expect(
      isNavigateMessage({ ...valid, path: "/", search: "", hash: "" }),
    ).toBe(true);
  });

  it("rejects a path that doesn't start with a single slash", () => {
    for (const path of ["", "jobs", "//evil.example/x", "/\\evil.example"]) {
      expect(isNavigateMessage({ ...valid, path })).toBe(false);
    }
  });

  it("rejects a search or hash that would change the path", () => {
    expect(isNavigateMessage({ ...valid, search: "/x" })).toBe(false);
    expect(isNavigateMessage({ ...valid, hash: "/x" })).toBe(false);
  });

  it("rejects anything missing a part", () => {
    for (const key of ["slug", "path", "search", "hash"]) {
      expect(isNavigateMessage({ ...valid, [key]: undefined })).toBe(false);
    }
    expect(isNavigateMessage({ ...valid, type: "poc:location" })).toBe(false);
  });
});

describe("reportRequest", () => {
  it("flags that the Shell carries out Navigation requests", () => {
    expect(reportRequest).toEqual({
      type: "poc:report-location",
      navigate: true,
    });
  });
});

describe("isReportRequest", () => {
  it("accepts a request with or without the navigate flag", () => {
    expect(isReportRequest({ type: "poc:report-location" })).toBe(true);
    expect(isReportRequest(reportRequest)).toBe(true);
  });
});

describe("leaveWarningMessage", () => {
  it("says what would be lost, where the App describes it", () => {
    expect(leaveWarningMessage(true, "Files are still uploading.")).toEqual({
      type: "poc:leave-warning",
      active: true,
      message: "Files are still uploading.",
    });
  });

  it("carries no description where there's none", () => {
    expect(leaveWarningMessage(false)).toEqual({
      type: "poc:leave-warning",
      active: false,
    });
  });
});

describe("isLeaveWarningMessage", () => {
  it("accepts a warning with or without a description", () => {
    expect(isLeaveWarningMessage(leaveWarningMessage(true, "Gone"))).toBe(true);
    expect(isLeaveWarningMessage(leaveWarningMessage(false))).toBe(true);
  });

  it("rejects one that doesn't say whether it's active, or whose description isn't text", () => {
    const type = "poc:leave-warning";
    expect(isLeaveWarningMessage({ type })).toBe(false);
    expect(isLeaveWarningMessage({ type, active: "yes" })).toBe(false);
    expect(isLeaveWarningMessage({ type, active: true, message: 1 })).toBe(
      false,
    );
    expect(isLeaveWarningMessage({ type: "other", active: true })).toBe(false);
  });
});
