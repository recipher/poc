import { afterEach, describe, expect, it, vi } from "vitest";

import { isolationData } from "./isolation";

const user = {
  id: "1",
  name: "Ada Lovelace",
  email: "ada@example.com",
};

afterEach(() => {
  vi.useRealTimers();
});

describe("isolationData", () => {
  it("reads the sidebar's saved mode and the chosen theme from the request's cookie", () => {
    const request = new Request("https://worker.example/", {
      headers: { Cookie: "sidebar_state=true; theme=dark" },
    });

    expect(isolationData(request, user, ["worker"])).toEqual({
      user,
      visibleApps: ["worker"],
      sidebarOpen: true,
      theme: "dark",
    });
  });

  it("hands on the gated Apps the User sees, or that FGA is unavailable, for leaving out apps", () => {
    const request = new Request("https://worker.example/");

    expect(
      isolationData(request, user, ["worker", "access"]).visibleApps,
    ).toEqual(["worker", "access"]);
    expect(isolationData(request, user, "unavailable").visibleApps).toBe(
      "unavailable",
    );
  });

  it("hands on the page's Impersonation, for the Shell header", () => {
    const request = new Request("https://worker.example/");
    const impersonation = {
      offered: false,
      impersonator: { ...user, id: "2", name: "Alice" },
    };

    expect(isolationData(request, user, [], impersonation).impersonation).toBe(
      impersonation,
    );
  });

  it("hands on what's planned for the banners, as of when it was read", () => {
    vi.useFakeTimers({ now: Date.parse("2030-05-01T08:00:00Z") });
    const request = new Request("https://worker.example/");
    const suite = { at: "2030-06-01T18:00:00Z", message: "Upgrading Aurora." };
    const app = { at: "2030-05-01T09:00:00Z" };

    expect(
      isolationData(request, user, [], undefined, { suite, app }).planned,
    ).toEqual({ suite, app, now: Date.parse("2030-05-01T08:00:00Z") });
  });

  it("has no theme when none is chosen", () => {
    const request = new Request("https://worker.example/");

    expect(isolationData(request, user, [])).toEqual({
      user,
      visibleApps: [],
      sidebarOpen: false,
      theme: undefined,
    });
  });
});
