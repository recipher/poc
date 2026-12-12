import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StatusPage } from "./status-page";

/** What a route's error boundary gets for a thrown `data()` or `Response`. */
function errorResponse(status: number, statusText = "") {
  return { status, statusText, internal: false, data: null };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("StatusPage", () => {
  it("says a missing page doesn't exist, under the App's name, with a link home", () => {
    render(<StatusPage error={errorResponse(404)} app="Worker" home="/" />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName(
      "Worker",
    );
    expect(screen.getByText("Not found")).toBeInTheDocument();
    expect(
      screen.getByText("The page you’re looking for doesn’t exist."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Worker" }),
    ).toHaveAttribute("href", "/");
  });

  it("gives another client error's status and its status text", () => {
    render(
      <StatusPage
        error={errorResponse(403, "Forbidden")}
        app="Worker"
        home="/"
      />,
    );

    expect(screen.getByText("Error 403")).toBeInTheDocument();
    expect(screen.getByText("Forbidden")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Worker" }),
    ).toBeInTheDocument();
  });

  it("falls back to a general sentence for a client error without status text", () => {
    render(<StatusPage error={errorResponse(400)} app="Worker" home="/" />);

    expect(screen.getByText("Error 400")).toBeInTheDocument();
    expect(
      screen.getByText("The request couldn’t be completed."),
    ).toBeInTheDocument();
  });

  it("says a server error went wrong on our side, and offers to try again by reloading", async () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { reload });
    render(
      <StatusPage
        error={errorResponse(500, "Internal Server Error")}
        app="Worker"
        home="/"
      />,
    );

    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Something went wrong on our side. Try again in a moment.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Worker" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("treats a thrown error as a server error", () => {
    render(
      <StatusPage error={new Error("Something broke")} app="Worker" home="/" />,
    );

    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("doesn't offer to try again for a client error, which would fail again", () => {
    render(<StatusPage error={errorResponse(404)} app="Worker" home="/" />);
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
    cleanup();

    render(<StatusPage error={errorResponse(403)} app="Worker" home="/" />);
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });

  it("shows a thrown error's stack in dev", () => {
    const error = new Error("Something broke");
    error.stack = "Error: Something broke\n    at loader (root.tsx:1:1)";
    render(<StatusPage error={error} app="Worker" home="/" dev />);

    expect(screen.getByText(/at loader \(root\.tsx:1:1\)/)).toBeInTheDocument();
  });

  it("never shows the stack outside dev", () => {
    const error = new Error("Something broke");
    error.stack = "Error: Something broke\n    at loader (root.tsx:1:1)";
    render(<StatusPage error={error} app="Worker" home="/" />);

    expect(screen.queryByText(/at loader/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Something broke/)).not.toBeInTheDocument();
  });

  it("has no top bar by default, as inside an App's chrome", () => {
    render(<StatusPage error={errorResponse(404)} app="Worker" home="/" />);

    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
  });

  it("shows a plain Pock top bar when asked, as a whole document", () => {
    render(
      <StatusPage error={errorResponse(404)} app="Pock" home="/" topBar />,
    );

    expect(screen.getByRole("banner")).toHaveTextContent(/^Pock$/);
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName(
      "Pock",
    );
    expect(screen.getByRole("link", { name: "Back to Pock" })).toHaveAttribute(
      "href",
      "/",
    );
  });
});
