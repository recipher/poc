import { describe, expect, it } from "vitest";

import { loader } from "./index";

describe("index", () => {
  it("redirects to the Home app", () => {
    const response = loader();

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/home");
  });
});
