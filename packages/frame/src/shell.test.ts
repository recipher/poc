import { describe, expect, it } from "vitest";

import {
  isBridged,
  ownHref,
  shellHref,
  shellPath,
  withoutShellParam,
  withShellParam,
} from "./shell";

function request(url: string, dest?: string) {
  return new Request(url, {
    headers: dest ? { "Sec-Fetch-Dest": dest } : {},
  });
}

describe("isBridged", () => {
  const marked = "https://shell.example/worker?_shell=bridge";

  it("is true for a marked, framed load", () => {
    expect(isBridged(request(marked, "iframe"))).toBe(true);
  });

  it("is true for a marked data request or an unknown destination", () => {
    expect(isBridged(request(marked, "empty"))).toBe(true);
    expect(isBridged(request(marked))).toBe(true);
  });

  it("is false for a marked URL loaded at the top level", () => {
    expect(isBridged(request(marked, "document"))).toBe(false);
  });

  it("is false without the marker", () => {
    expect(isBridged(request("https://shell.example/worker", "iframe"))).toBe(
      false,
    );
  });
});

describe("withoutShellParam", () => {
  it("drops the marker and keeps the rest", () => {
    expect(withoutShellParam("?x=1&_shell=bridge")).toBe("?x=1");
    expect(withoutShellParam("?_shell=bridge")).toBe("");
    expect(withoutShellParam("")).toBe("");
  });

  it("keeps a parameter that's only on or off as the App writes it", () => {
    const search = "?archived=&q=a%3D&_shell=bridge";
    expect(withoutShellParam(search)).toBe("?archived&q=a%3D");
    expect(withShellParam(search)).toBe("?archived&q=a%3D&_shell=bridge");
  });
});

describe("withShellParam", () => {
  it("adds the marker once", () => {
    expect(withShellParam("?x=1")).toBe("?x=1&_shell=bridge");
    expect(withShellParam("?_shell=bridge")).toBe("?_shell=bridge");
    expect(withShellParam("")).toBe("?_shell=bridge");
  });
});

describe("shellPath", () => {
  it("puts the app's location under its slug", () => {
    expect(
      shellPath("worker", { path: "/jobs/42", search: "?x=1", hash: "#notes" }),
    ).toBe("/worker/jobs/42?x=1#notes");
  });

  it("writes a parameter that's only on or off as the App does, and the rest as they came", () => {
    const search = "?archived=&token=a%20b=&eor=";
    expect(shellPath("worker", { path: "/", search, hash: "" })).toBe(
      "/worker?archived&token=a%20b=&eor",
    );
  });

  it("maps the app's root to the bare slug", () => {
    expect(shellPath("worker", { path: "/", search: "", hash: "" })).toBe(
      "/worker",
    );
  });
});

describe("shellHref", () => {
  it("is the Shell URL for a Location in an App, on the Shell's origin", () => {
    expect(
      shellHref("https://shell.example", "account", {
        path: "/accounts/7",
        search: "?tab=notes",
        hash: "#top",
      }),
    ).toBe("https://shell.example/account/accounts/7?tab=notes#top");
  });

  it("is the bare slug for the App's root", () => {
    expect(
      shellHref("https://shell.example", "worker", {
        path: "/",
        search: "",
        hash: "",
      }),
    ).toBe("https://shell.example/worker");
  });
});

describe("ownHref", () => {
  const worker = "https://worker.example";

  it("is the Own URL for a Bridged Shell's Location, without the bridge marker", () => {
    expect(
      ownHref(worker, "worker", {
        pathname: "/worker/jobs/42",
        search: "?x=1&_shell=bridge",
        hash: "#notes",
      }),
    ).toBe("https://worker.example/jobs/42?x=1#notes");
  });

  it("is the App's root for its Shell URL's root", () => {
    expect(
      ownHref(worker, "worker", {
        pathname: "/worker",
        search: "?_shell=bridge",
        hash: "",
      }),
    ).toBe("https://worker.example/");
  });
});
