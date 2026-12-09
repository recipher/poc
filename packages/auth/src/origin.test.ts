import { describe, expect, it } from "vitest";

import { fromOrigin } from "./origin.ts";

const shellUrl = "https://poc.example/some/path";

const post = (origin?: string) =>
  new Request("http://internal.example/assistant/replies", {
    method: "POST",
    headers: origin ? { Origin: origin } : {},
  });

describe("fromOrigin", () => {
  it("takes a request from the public URL's origin, whatever the request's own URL", () => {
    expect(fromOrigin(post("https://poc.example"), shellUrl)).toBe(true);
  });

  it("refuses another origin, a missing Origin, or no public URL", () => {
    expect(fromOrigin(post("https://evil.example"), shellUrl)).toBe(false);
    expect(fromOrigin(post(), shellUrl)).toBe(false);
    expect(fromOrigin(post("https://poc.example"), undefined)).toBe(false);
  });
});
