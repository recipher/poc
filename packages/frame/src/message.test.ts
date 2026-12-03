import { describe, expect, it } from "vitest";

import { isLocationMessage, locationMessage } from "./message";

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
