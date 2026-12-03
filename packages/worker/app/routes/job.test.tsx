import { render, screen } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import Job from "./job";

describe("Job", () => {
  it("shows the job and links back to the list", async () => {
    const Stub = createRoutesStub([
      {
        path: "/jobs/:id",
        Component: () => (
          <Job {...({ params: { id: "42" } } as Parameters<typeof Job>[0])} />
        ),
      },
    ]);
    render(<Stub initialEntries={["/jobs/42"]} />);

    expect(
      await screen.findByRole("heading", { name: "Job 42" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All jobs" })).toHaveAttribute(
      "href",
      "/",
    );
  });
});
