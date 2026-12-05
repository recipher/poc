import { describe, expect, it } from "vitest";

import NotFound, { loader } from "./not-found";

describe("not found", () => {
  it("responds 404", () => {
    expect(() => loader()).toThrow(
      expect.objectContaining({ init: { status: 404 } }),
    );
  });

  it("renders nothing of its own, leaving the 404 to the root", () => {
    expect(NotFound()).toBeNull();
  });
});
