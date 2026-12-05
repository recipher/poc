import { describe, expect, it } from "vitest";

import { frameSrc } from "./apps";

describe("frameSrc", () => {
  const url = "https://poc-worker.example.com";

  it("frames the app root", () => {
    expect(frameSrc(url, "", "")).toBe("https://poc-worker.example.com/");
  });

  it("passes the path and query through", () => {
    expect(frameSrc(url, "jobs/42", "?x=1")).toBe(
      "https://poc-worker.example.com/jobs/42?x=1",
    );
  });

  it("copes with a trailing slash on the app URL", () => {
    expect(frameSrc(`${url}/`, "jobs", "")).toBe(
      "https://poc-worker.example.com/jobs",
    );
  });
});
