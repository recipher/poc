import { act, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlannedMaintenanceBanner } from "./planned-maintenance-banner";

// Rendered on the server at 16:00 UTC, two hours before Maintenance is due.
const now = Date.parse("2026-12-15T16:00:00Z");
const at = "2026-12-15T18:00:00Z";
const until = "2026-12-15T20:00:00Z";

beforeEach(() => {
  vi.useFakeTimers({ now, toFake: ["Date", "setInterval", "clearInterval"] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

/** The banner as the server renders it: no effects, so in UTC. */
function serverRendered(element: React.ReactElement) {
  const container = document.createElement("div");
  container.innerHTML = renderToString(element);
  return container;
}

describe("the Planned Maintenance banner, as the server renders it", () => {
  it("says when the suite's Maintenance starts and ends, in UTC", () => {
    const banner = serverRendered(
      <PlannedMaintenanceBanner at={at} until={until} now={now} />,
    );

    expect(banner).toHaveTextContent(
      "Pock will be under maintenance from Tue 15 Dec, 18:00 UTC (in 2 h) until 20:00 UTC.",
    );
  });

  it("names the App whose Maintenance it is", () => {
    const banner = serverRendered(
      <PlannedMaintenanceBanner slug="worker" at={at} now={now} />,
    );

    expect(banner).toHaveTextContent(
      "Worker will be under maintenance from Tue 15 Dec, 18:00 UTC (in 2 h).",
    );
  });

  it("stops after the start without an until", () => {
    const banner = serverRendered(
      <PlannedMaintenanceBanner at={at} now={now} />,
    );

    expect(banner.textContent).toBe(
      "Pock will be under maintenance from Tue 15 Dec, 18:00 UTC (in 2 h).",
    );
  });

  it("gives the whole date of an until on another day", () => {
    const banner = serverRendered(
      <PlannedMaintenanceBanner
        at={at}
        until="2026-12-16T02:30:00Z"
        now={now}
      />,
    );

    expect(banner).toHaveTextContent(
      "from Tue 15 Dec, 18:00 UTC (in 2 h) until Wed 16 Dec, 02:30 UTC.",
    );
  });

  it("follows the sentence with the message", () => {
    const banner = serverRendered(
      <PlannedMaintenanceBanner
        at={at}
        until={until}
        message="Upgrading Aurora."
        now={now}
      />,
    );

    expect(banner).toHaveTextContent(
      "Pock will be under maintenance from Tue 15 Dec, 18:00 UTC (in 2 h) until 20:00 UTC. Upgrading Aurora.",
    );
  });

  it("says Maintenance is due now once its start has passed", () => {
    const banner = serverRendered(
      <PlannedMaintenanceBanner
        slug="worker"
        at={at}
        until={until}
        message="Moving Worker to a new database."
        now={Date.parse("2026-12-15T18:05:00Z")}
      />,
    );

    expect(banner.textContent).toBe(
      "Worker's maintenance is due to start now. Moving Worker to a new database.",
    );
  });

  it("gives minutes when it's due within the hour", () => {
    const banner = serverRendered(
      <PlannedMaintenanceBanner
        at={at}
        now={Date.parse("2026-12-15T17:15:00Z")}
      />,
    );

    expect(banner).toHaveTextContent("(in 45 min)");
  });
});

describe("the Planned Maintenance banner, in the browser", () => {
  it("hydrates without a mismatch, then shows the times in the browser's time zone", async () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    const element = (
      <PlannedMaintenanceBanner at={at} until={until} now={now} />
    );
    const container = serverRendered(element);
    document.body.append(container);
    const recoverable = vi.fn();
    const error = vi.spyOn(console, "error");

    await act(async () => {
      hydrateRoot(container, element, { onRecoverableError: recoverable });
    });

    expect(recoverable).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    // 18:00 and 20:00 UTC are 03:00 and 05:00 the next day in Tokyo.
    expect(container).toHaveTextContent(/16.*0?3:00.*\(in 2 h\).*0?5:00/);
    expect(container).not.toHaveTextContent("UTC");
    container.remove();
  });

  it("keeps how long is left current each minute, then says it's due now", async () => {
    render(<PlannedMaintenanceBanner slug="worker" at={at} now={now} />);

    await act(async () => {
      vi.advanceTimersByTime(60 * 60_000);
    });
    expect(screen.getByText(/in 1 h/)).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(59 * 60_000);
    });
    expect(screen.getByText(/in 1 min/)).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(
      screen.getByText("Worker's maintenance is due to start now."),
    ).toBeInTheDocument();
  });
});
