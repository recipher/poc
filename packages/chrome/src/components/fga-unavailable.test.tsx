import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { data } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { FgaUnavailable, isFgaUnavailable } from "./fga-unavailable";

describe("FgaUnavailable", () => {
  it("says the App couldn't check the User's access, and offers to try again", async () => {
    const onRetry = vi.fn();
    render(<FgaUnavailable app="Worker" onRetry={onRetry} />);

    expect(
      screen.getByRole("heading", {
        name: "Worker couldn’t check your access",
      }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("disables Try again while retrying", () => {
    render(<FgaUnavailable app="Worker" onRetry={() => {}} retrying />);

    expect(screen.getByRole("button", { name: "Try again" })).toBeDisabled();
  });
});

describe("isFgaUnavailable", () => {
  /** What a route's error boundary gets for a thrown `data()`. */
  function errorResponse(status: number, statusText: string) {
    return { status, statusText, internal: false, data: null };
  }

  it("recognises a gate's 503 for FGA's silence", () => {
    expect(isFgaUnavailable(errorResponse(503, "FGA is unavailable"))).toBe(
      true,
    );
  });

  it("isn't any other error", () => {
    expect(isFgaUnavailable(errorResponse(503, "Down"))).toBe(false);
    expect(isFgaUnavailable(errorResponse(404, "FGA is unavailable"))).toBe(
      false,
    );
    expect(isFgaUnavailable(new Error("FGA is unavailable"))).toBe(false);
    expect(isFgaUnavailable(data(null, { status: 503 }))).toBe(false);
  });
});
