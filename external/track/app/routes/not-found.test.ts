import { describe, expect, it } from "vitest";

import { loader } from "./not-found";

describe("not found", () => {
  it("responds 404", () => {
    expect(() => loader()).toThrow(
      expect.objectContaining({ init: { status: 404 } }),
    );
  });
});
