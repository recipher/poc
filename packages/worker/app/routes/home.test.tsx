import { render, screen } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import Home from "./home";

describe("Home", () => {
  it("shows the app name, a shared button and a job", async () => {
    const Stub = createRoutesStub([{ path: "/", Component: Home }]);
    render(<Stub />);

    expect(
      await screen.findByRole("heading", { name: "Worker" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Button" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Job 42" })).toHaveAttribute(
      "href",
      "/jobs/42",
    );
  });
});
