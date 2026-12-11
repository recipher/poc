import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { maintenancePage } from "./maintenance";

/** Shows the page's document as the browser would, with no User about. */
function show(html: string) {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
}

const page = document;

/** Runs the page's scripts, as the browser would on loading it. */
function runScripts(html: string) {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  for (const script of parsed.querySelectorAll("script")) {
    new Function(script.textContent)();
  }
}

/** Puts this process, and so the dates the page shows, in time zone `zone`. */
function inZone(zone: string) {
  process.env.TZ = zone;
}

const zone = process.env.TZ;
afterEach(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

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

  it("says when POC_MAINTENANCE on this server shut it, and how to reopen", () => {
    show(maintenancePage({ since: "2026-12-10T09:00:00Z", local: true }));

    expect(page.body).toHaveTextContent(
      "POC_MAINTENANCE on this server shut it, so npm run maintenance can’t reopen it: restart the server without POC_MAINTENANCE.",
    );
  });

  it("says nothing of POC_MAINTENANCE when the switch shut it", () => {
    show(maintenancePage({ since: "2026-12-10T09:00:00Z" }));

    expect(page.body).not.toHaveTextContent("POC_MAINTENANCE");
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
    expect(page.body).not.toContainHTML("<script>alert(1)</script>");
  });

  it("shows when it's expected back in the browser's time zone, naming it", () => {
    inZone("Asia/Tokyo");
    const html = maintenancePage({
      since: "2026-12-10T09:00:00Z",
      until: "2099-01-01T00:30:00Z",
    });
    show(html);

    runScripts(html);

    const until = page.querySelector("time");
    expect(until).toHaveAttribute("datetime", "2099-01-01T00:30:00.000Z");
    expect(until).toHaveTextContent(/9:30/);
    expect(until).toHaveTextContent(/2099/);
    expect(until).toHaveTextContent(/GMT\+9/);
    expect(until).not.toHaveTextContent(/UTC/);
  });

  it("leaves out an until that isn't a time", () => {
    show(maintenancePage({ since: "2026-12-10T09:00:00Z", until: "soon" }));

    expect(screen.queryByText(/Expected back/)).not.toBeInTheDocument();
  });
});
