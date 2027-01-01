import { act, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Moment } from "./moment";

// Half past midnight on 6 June in the UK, and half past eight in Tokyo.
const at = new Date("2026-06-05T23:30:00Z");
const now = new Date("2026-06-06T02:30:00Z");

beforeEach(() => {
  vi.stubEnv("TZ", "Asia/Tokyo");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  document.body.replaceChildren();
});

const time = () => screen.getByRole("time");

describe("Moment", () => {
  it("shows when it happened in the reader's zone, without a label", () => {
    render(<Moment at={at} />);

    expect(time()).toHaveTextContent(/^6 Jun 2026, 08:30$/);
    expect(time()).toHaveAttribute("datetime", "2026-06-05T23:30:00.000Z");
  });

  it("takes an ISO string, as JSON carries it", () => {
    render(<Moment at="2026-06-05T23:30:00Z" />);

    expect(time()).toHaveTextContent(/^6 Jun 2026, 08:30$/);
  });

  it("gives its seconds when asked to", () => {
    render(<Moment at={at} seconds />);

    expect(time()).toHaveTextContent(/^6 Jun 2026, 08:30:00$/);
  });

  it("shows only the reader's day", () => {
    render(<Moment at={at} show="day" />);

    expect(time()).toHaveTextContent(/^6 Jun 2026$/);
  });

  it("says how long ago, with the exact time on hover", () => {
    render(<Moment at={at} show="ago" now={now} />);

    expect(time()).toHaveTextContent(/^3 hours ago$/);
    expect(time()).toHaveAttribute("title", "6 Jun 2026, 08:30");
  });

  it("shows UK time and says so, unless a column's heading does", () => {
    render(<Moment at={at} uk />);
    expect(time()).toHaveTextContent(/^6 Jun 2026, 00:30 UK time$/);
  });

  it("leaves the label to a column's heading", () => {
    render(<Moment at={at} uk="unlabelled" />);
    expect(time()).toHaveTextContent(/^6 Jun 2026, 00:30$/);
  });

  it("shows the UK's day, whatever the reader's", () => {
    vi.stubEnv("TZ", "America/New_York");
    render(<Moment at={at} uk show="day" />);

    expect(time()).toHaveTextContent(/^6 Jun 2026$/);
  });

  it("names UK time in the hover of how long ago", () => {
    render(<Moment at={at} uk show="ago" now={now} />);

    expect(time()).toHaveAttribute("title", "6 Jun 2026, 00:30 UK time");
  });
});

describe("Moment, on a full page load", () => {
  /** What the server sends, which runs in UTC. */
  function served(element: React.ReactElement) {
    vi.stubEnv("TZ", "UTC");
    const container = document.createElement("div");
    container.innerHTML = renderToString(element);
    document.body.append(container);
    vi.stubEnv("TZ", "Asia/Tokyo");
    return container;
  }

  async function hydrate(container: Element, element: React.ReactElement) {
    const recoverable = vi.fn();
    const error = vi.spyOn(console, "error");
    await act(async () => {
      hydrateRoot(container, element, { onRecoverableError: recoverable });
    });
    expect(recoverable).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  }

  it.each([
    ["exact", "5 Jun 2026, 23:30", "6 Jun 2026, 08:30"],
    ["day", "5 Jun 2026", "6 Jun 2026"],
  ] as const)(
    "holds the space of the %s time with UTC, then shows the reader's",
    async (show, utc, local) => {
      const element = <Moment at={at} show={show} />;
      const container = served(element);
      const drawn = container.querySelector("time")!;
      expect(drawn.textContent).toBe(utc);
      expect(drawn).toHaveClass("invisible");

      await hydrate(container, element);

      expect(container.querySelector("time")!.textContent).toBe(local);
      expect(container.querySelector("time")).not.toHaveClass("invisible");
    },
  );

  it("draws UK time at once, as it needs no correction", async () => {
    const element = <Moment at={at} uk />;
    const container = served(element);
    const text = "6 Jun 2026, 00:30 UK time";
    expect(container.querySelector("time")!.textContent).toBe(text);
    expect(container.querySelector("time")).not.toHaveClass("invisible");

    await hydrate(container, element);

    expect(container.querySelector("time")!.textContent).toBe(text);
  });

  it("brings how long ago up to date when the page loads later than it was drawn", async () => {
    vi.useFakeTimers({ now, toFake: ["Date"] });
    const element = <Moment at={at} show="ago" />;
    const container = served(element);
    expect(container.querySelector("time")!.textContent).toBe("3 hours ago");
    expect(container.querySelector("time")).not.toHaveAttribute("title");

    vi.setSystemTime(new Date("2026-06-06T03:30:00Z"));
    await hydrate(container, element);

    expect(container.querySelector("time")!.textContent).toBe("4 hours ago");
    expect(container.querySelector("time")).toHaveAttribute(
      "title",
      "6 Jun 2026, 08:30",
    );
  });
});
