import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { maintenancePage } from "./maintenance";

/** Shows the page's document as the browser would, with no User about. */
function show(html: string) {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
}

const page = document;

describe("the maintenance page", () => {
  it("names the App under Maintenance, with nothing else to say", () => {
    show(maintenancePage({ slug: "worker", since: "2026-12-10T09:00:00Z" }));

    expect(page.title).toBe("Worker is under maintenance");
    expect(
      screen.getByRole("heading", { name: "Worker is under maintenance" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("It’s shut while work is done on it. Try again later."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Expected back/)).not.toBeInTheDocument();
  });

  it("names the whole suite without an App", () => {
    show(maintenancePage({ since: "2026-12-10T09:00:00Z" }));

    expect(
      screen.getByRole("heading", { name: "Pock is under maintenance" }),
    ).toBeInTheDocument();
  });

  it("shows the message and when it's expected back, when given", () => {
    show(
      maintenancePage({
        slug: "account",
        since: "2026-12-10T09:00:00Z",
        until: "2026-12-10T11:30:00Z",
        message: "Moving Accounts to a new database.",
      }),
    );

    expect(
      screen.getByText("Moving Accounts to a new database."),
    ).toBeInTheDocument();
    const until = screen.getByText("11:30 UTC on 10 December 2026");
    expect(until.closest("p")).toHaveTextContent(
      "Expected back by 11:30 UTC on 10 December 2026.",
    );
    expect(until).toHaveAttribute("datetime", "2026-12-10T11:30:00.000Z");
  });

  it("shows the message as text, never as markup", () => {
    show(
      maintenancePage({
        since: "2026-12-10T09:00:00Z",
        message: "<script>alert(1)</script> & more",
      }),
    );

    expect(
      screen.getByText("<script>alert(1)</script> & more"),
    ).toBeInTheDocument();
    expect(page.querySelector("script")).toBeNull();
  });

  it("leaves out an until that isn't a time", () => {
    show(maintenancePage({ since: "2026-12-10T09:00:00Z", until: "soon" }));

    expect(screen.queryByText(/Expected back/)).not.toBeInTheDocument();
  });
});
