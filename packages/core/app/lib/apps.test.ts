import { describe, expect, it } from "vitest";

import { findApp, frameSrc } from "./apps";

describe("findApp", () => {
  it("finds an app by slug", () => {
    expect(findApp("worker")?.label).toBe("Worker");
  });

  it("finds nothing for an unknown or missing slug", () => {
    expect(findApp("nope")).toBeUndefined();
    expect(findApp(undefined)).toBeUndefined();
  });
});

describe("frameSrc", () => {
  const url = "https://example.com/_apps/worker";

  it("frames the app root", () => {
    expect(frameSrc(url, "", "")).toBe("https://example.com/_apps/worker/");
  });

  it("passes the path and query through", () => {
    expect(frameSrc(url, "jobs/42", "?x=1")).toBe(
      "https://example.com/_apps/worker/jobs/42?x=1",
    );
  });

  it("copes with a trailing slash on the app URL", () => {
    expect(frameSrc(`${url}/`, "jobs", "")).toBe(
      "https://example.com/_apps/worker/jobs",
    );
  });
});
