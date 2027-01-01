import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Count } from "./count";

describe("Count", () => {
  it("reads as a word of its own after its label", () => {
    render(
      <h2>
        Requests
        <Count of={12} />
      </h2>,
    );

    expect(
      screen.getByRole("heading", { name: "Requests 12" }),
    ).toBeInTheDocument();
  });

  it("is left out at zero", () => {
    render(
      <h2>
        Requests
        <Count of={0} />
      </h2>,
    );

    expect(screen.getByRole("heading").textContent).toBe("Requests");
  });
});
