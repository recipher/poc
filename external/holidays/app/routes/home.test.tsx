import { render, screen } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import Home from "./home";

describe("Holidays' page", () => {
  it("shows its title", async () => {
    const Stub = createRoutesStub([{ path: "/", Component: Home }]);
    render(<Stub />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Holidays" }),
    ).toBeInTheDocument();
  });
});
