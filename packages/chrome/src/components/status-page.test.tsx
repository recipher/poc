import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { maintenancePage } from "../maintenance";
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

  it("puts the pill in the heading, which still takes the App's name", () => {
    render(<StatusPage error={errorResponse(404)} app="Worker" />);

    const heading = screen.getByRole("heading", { level: 1, name: "Worker" });
    expect(heading).toHaveTextContent("Not found");
  });

  it("leads back to the root by default", () => {
    render(<StatusPage error={errorResponse(404)} app="Worker" />);

    expect(
      screen.getByRole("link", { name: "Back to Worker" }),
    ).toHaveAttribute("href", "/");
  });

  it("shows the App's name as text, never as markup", () => {
    render(<StatusPage error={errorResponse(404)} app="<b>Worker</b>" />);

    expect(
      screen.getByRole("heading", { level: 1, name: "<b>Worker</b>" }),
    ).toBeInTheDocument();
  });

  it("gives another client error's status and its status text", () => {
    render(<StatusPage error={errorResponse(403, "Forbidden")} app="Worker" />);

    expect(screen.getByText("Error 403")).toBeInTheDocument();
    expect(screen.getByText("Forbidden")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Worker" }),
    ).toBeInTheDocument();
  });

  it("falls back to a general sentence for a client error without status text", () => {
    render(<StatusPage error={errorResponse(400)} app="Worker" />);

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
    render(<StatusPage error={new Error("Something broke")} app="Worker" />);

    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("doesn't offer to try again for a client error, which would fail again", () => {
    render(<StatusPage error={errorResponse(404)} app="Worker" />);
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
    cleanup();

    render(<StatusPage error={errorResponse(403)} app="Worker" />);
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });

  it("shows a thrown error's stack in dev", () => {
    const error = new Error("Something broke");
    error.stack = "Error: Something broke\n    at loader (root.tsx:1:1)";
    render(<StatusPage error={error} app="Worker" dev />);

    expect(screen.getByText(/at loader \(root\.tsx:1:1\)/)).toBeInTheDocument();
  });

  it("never shows the stack outside dev", () => {
    const error = new Error("Something broke");
    error.stack = "Error: Something broke\n    at loader (root.tsx:1:1)";
    render(<StatusPage error={error} app="Worker" />);

    expect(screen.queryByText(/at loader/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Something broke/)).not.toBeInTheDocument();
  });

  it("has no top bar by default, as inside an App's chrome", () => {
    render(<StatusPage error={errorResponse(404)} app="Worker" />);

    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
  });

  it("sits at the left of an App's page, as the framed Maintenance page does", () => {
    render(<StatusPage error={errorResponse(404)} app="Worker" />);

    const column = screen.getByRole("heading", { level: 1 }).parentElement!;
    expect(getComputedStyle(column).marginLeft).toBe("0px");
  });

  it("closes its heading's row with a line, as an App header does", () => {
    render(<StatusPage error={errorResponse(404)} app="Worker" />);

    expect(lineUnder(screen.getByRole("heading", { level: 1 }))).toBe(true);
  });

  it("draws no line under its heading as a whole document", () => {
    render(<StatusPage error={errorResponse(404)} app="Pock" topBar />);

    expect(lineUnder(screen.getByRole("heading", { level: 1 }))).toBe(false);
  });

  it("centres its column under the top bar, as a whole document", () => {
    render(<StatusPage error={errorResponse(404)} app="Pock" topBar />);

    const column = screen.getByRole("heading", { level: 1 }).parentElement!;
    expect(getComputedStyle(column).marginLeft).toBe("auto");
  });

  it("shows a plain Pock top bar when asked, as a whole document", () => {
    render(<StatusPage error={errorResponse(404)} app="Pock" topBar />);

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

/**
 * Whether a 1px line closes the row `heading` sits in: its parent's bottom
 * border.
 */
function lineUnder(heading: HTMLElement) {
  const row = getComputedStyle(heading.parentElement!);
  return row.borderBottomWidth === "1px" && row.borderBottomStyle === "solid";
}

/**
 * `element`'s elements as a tree of tags and their first classes, without
 * text, attributes or the `<style>` and `<script>`s around them.
 */
function shape(element: Element): string {
  const children = [...element.children]
    .filter((child) => !["STYLE", "SCRIPT"].includes(child.tagName))
    .map(shape)
    .join(",");
  const name = `${element.tagName.toLowerCase()}${element.classList[0] ? `.${element.classList[0]}` : ""}`;
  return children ? `${name}(${children})` : name;
}

describe("StatusPage and the Maintenance page", () => {
  const maintenance = new DOMParser().parseFromString(
    maintenancePage({ slug: "worker", since: "2026-12-10T09:00:00Z" }),
    "text/html",
  );

  it("share one frame: the top bar, then the column", () => {
    const { container } = render(
      <StatusPage error={errorResponse(404)} app="Pock" topBar />,
    );
    const frame = (root: Element) =>
      [...root.children]
        .filter((child) => !["STYLE", "SCRIPT"].includes(child.tagName))
        .map((child) => `${child.tagName.toLowerCase()}.${child.classList[0]}`);

    expect(frame(container.querySelector(".status-page")!)).toEqual([
      "header.top",
      "div.column",
    ]);
    expect(frame(maintenance.querySelector(".status-page")!)).toEqual([
      "header.top",
      "div.column",
    ]);
  });

  it("share one heading: the name, then the pill with its dot", () => {
    render(<StatusPage error={errorResponse(404)} app="Worker" />);

    expect(shape(screen.getByRole("heading", { level: 1 }))).toBe(
      "h1(span,span.pill(span.dot))",
    );
    expect(shape(maintenance.querySelector("h1")!)).toBe(
      "h1(span,span.pill(span.dot))",
    );
  });
});
