import { describe, expect, it } from "vitest";

import { isBridged, withoutShellParam, withShellParam } from "./shell";

function request(url: string, dest?: string) {
  return new Request(url, {
    headers: dest ? { "Sec-Fetch-Dest": dest } : {},
  });
}

describe("isBridged", () => {
  const marked = "https://platform.example/worker?_shell=bridge";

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
    expect(
      isBridged(request("https://platform.example/worker", "iframe")),
    ).toBe(false);
  });
});

describe("withoutShellParam", () => {
  it("drops the marker and keeps the rest", () => {
    expect(withoutShellParam("?x=1&_shell=bridge")).toBe("?x=1");
    expect(withoutShellParam("?_shell=bridge")).toBe("");
    expect(withoutShellParam("")).toBe("");
  });
});

describe("withShellParam", () => {
  it("adds the marker once", () => {
    expect(withShellParam("?x=1")).toBe("?x=1&_shell=bridge");
    expect(withShellParam("?_shell=bridge")).toBe("?_shell=bridge");
    expect(withShellParam("")).toBe("?_shell=bridge");
  });
});
