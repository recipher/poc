import { describe, expect, it } from "vitest";

import { isolationData } from "./isolation";

const user = {
  id: "1",
  name: "Ada Lovelace",
  email: "ada@example.com",
  roles: [],
};

describe("isolationData", () => {
  it("reads the sidebar's saved mode and the chosen theme from the request's cookie", () => {
    const request = new Request("https://worker.example/", {
      headers: { Cookie: "sidebar_state=true; theme=dark" },
    });

    expect(isolationData(request, user)).toEqual({
      user,
      roles: [],
      sidebarOpen: true,
      theme: "dark",
    });
  });

  it("hands on the User's roles, for leaving out apps", () => {
    const request = new Request("https://worker.example/");

    expect(
      isolationData(request, { ...user, roles: ["administrator"] }).roles,
    ).toEqual(["administrator"]);
  });

  it("hands on the page's Impersonation, for the header", () => {
    const request = new Request("https://worker.example/");
    const impersonation = {
      offered: false,
      impersonator: { ...user, id: "2", name: "Alice" },
    };

    expect(isolationData(request, user, impersonation).impersonation).toBe(
      impersonation,
    );
  });

  it("has no theme when none is chosen", () => {
    const request = new Request("https://worker.example/");

    expect(isolationData(request, user)).toEqual({
      user,
      roles: [],
      sidebarOpen: false,
      theme: undefined,
    });
  });
});
