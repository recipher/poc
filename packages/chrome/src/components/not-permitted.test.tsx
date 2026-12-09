import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { isNotPermitted, NotPermitted } from "./not-permitted";

describe("NotPermitted", () => {
  it("says only Administrators can use the App it names", () => {
    render(<NotPermitted app="Service" />);

    expect(
      screen.getByRole("heading", { name: "Not permitted" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Only Administrators can use Service."),
    ).toBeInTheDocument();
  });

  it("says why the User can't use the App, given a reason", () => {
    render(<NotPermitted app="Account" reason="You don't Own any Accounts." />);

    expect(screen.getByText("You don't Own any Accounts.")).toBeInTheDocument();
    expect(
      screen.queryByText("Only Administrators can use Account."),
    ).not.toBeInTheDocument();
  });
});

describe("isNotPermitted", () => {
  /** What a route's error boundary gets for a thrown `data()`. */
  function errorResponse(status: number, statusText: string) {
    return { status, statusText, internal: false, data: null };
  }

  it("recognises the App gate's 403", () => {
    expect(isNotPermitted(errorResponse(403, "Not permitted"))).toBe(true);
  });

  it("isn't any other error", () => {
    expect(isNotPermitted(errorResponse(403, "Forbidden"))).toBe(false);
    expect(isNotPermitted(errorResponse(404, "Not permitted"))).toBe(false);
    expect(isNotPermitted(new Error("Not permitted"))).toBe(false);
  });
});
