import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster, toastError, toastNotice, toastSuccess } from "./sonner";

beforeEach(() => {
  // Sonner dismisses on an animation frame, which Vitest doesn't fake by
  // default.
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "Date",
    ],
  });
  render(<Toaster theme="light" />);
});

afterEach(() => {
  elapse(10_000);
  vi.useRealTimers();
});

/**
 * Lets `ms` pass, a little at a time, so React renders what each timer
 * changed before the next one is due.
 */
function elapse(ms: number) {
  for (let step = 0; step < ms; step += 100) {
    act(() => vi.advanceTimersByTime(100));
  }
}

/** Shows a toast, as the Toaster draws it on the next tick. */
function show(toast: () => void) {
  act(() => {
    toast();
    vi.advanceTimersByTime(0);
  });
}

describe("toastSuccess", () => {
  it("is announced politely and goes by itself after about 4 seconds", () => {
    show(() => toastSuccess("Saved Ada Lovelace"));

    expect(screen.getByRole("status")).toHaveTextContent("Saved Ada Lovelace");
    expect(liveRegion(screen.getByRole("status"))).toBe("polite");
    elapse(3000);
    expect(screen.getByRole("status")).toBeInTheDocument();
    elapse(2000);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("toastError", () => {
  it("is announced assertively and stays until dismissed", () => {
    show(() => toastError("Couldn't save Ada Lovelace: it was archived"));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn't save Ada Lovelace: it was archived",
    );
    expect(liveRegion(screen.getByRole("alert"))).toBe("assertive");
    elapse(60_000);
    expect(screen.getByRole("alert")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close toast" }));
    elapse(1000);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("toastNotice", () => {
  it("is announced politely, shows a bell, and goes by itself after about 8 seconds", () => {
    show(() => toastNotice(<a href="/accounts/1">Acme Ltd changed</a>));

    expect(screen.getByRole("status")).toContainElement(
      screen.getByRole("link", { name: "Acme Ltd changed" }),
    );
    expect(liveRegion(screen.getByRole("status"))).toBe("polite");
    expect(
      toastOf(screen.getByRole("status"))?.querySelector("[data-icon] svg"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Close toast" }),
    ).not.toBeInTheDocument();
    elapse(7000);
    expect(screen.getByRole("status")).toBeInTheDocument();
    elapse(2000);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("stacks with the notices already showing, each going in its own time", () => {
    show(() => toastNotice(<p>Acme Ltd changed</p>));
    elapse(4000);
    show(() => toastNotice(<p>Ada Lovelace changed</p>));
    elapse(1000);

    expect(
      screen.getAllByRole("status").map((each) => each.textContent),
    ).toEqual(
      expect.arrayContaining(["Acme Ltd changed", "Ada Lovelace changed"]),
    );
    elapse(4000);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Ada Lovelace changed",
    );
  });
});

/**
 * How the live region around a toast announces it: a screen reader takes
 * the nearest one's politeness.
 */
function liveRegion(toast: HTMLElement) {
  return toast.closest("[aria-live]")?.getAttribute("aria-live");
}

/** The whole toast a toast's content sits in, icon and all. */
function toastOf(content: HTMLElement) {
  return content.closest("[data-sonner-toast]");
}

describe("one toast at a time", () => {
  it("replaces the last toast with the newest", () => {
    show(() => toastError("Couldn't save Ada Lovelace"));
    show(() => toastSuccess("Saved Grace Hopper"));
    elapse(1000);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Saved Grace Hopper");
    expect(liveRegion(screen.getByRole("status"))).toBe("polite");
  });
});
