import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WhileLoading } from "./while-loading";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const after = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const slow = "This is taking longer than usual…";

function Page(props: Partial<React.ComponentProps<typeof WhileLoading>>) {
  return (
    <WhileLoading loading label="Pay groups" {...props}>
      <a href="/old">Old page</a>
    </WhileLoading>
  );
}
/** What the old page is dimmed by, if it is. */
const dimmed = () =>
  screen.getByRole("link", { name: "Old page" }).closest("[data-dimmed]") !==
  null;
const heard = () => screen.getByRole("status").textContent;

describe("WhileLoading", () => {
  it("dims what's there after 0.2 seconds, and no sooner", () => {
    render(<Page />);

    after(199);
    expect(dimmed()).toBe(false);
    after(1);
    expect(dimmed()).toBe(true);
  });

  it("says so after 5 seconds, until it has loaded", () => {
    const { rerender } = render(<Page />);

    after(4999);
    expect(screen.queryByText(slow)).not.toBeInTheDocument();
    after(1);
    expect(screen.getByText(slow)).toBeInTheDocument();

    rerender(<Page loading={false} />);
    expect(screen.queryByText(slow)).not.toBeInTheDocument();
    expect(dimmed()).toBe(false);
  });

  it("tells a screen reader after 1 second, then that it has loaded", () => {
    const { rerender } = render(<Page />);

    after(999);
    expect(heard()).toBe("");
    after(1);
    expect(heard()).toBe("Loading Pay groups…");

    rerender(<Page loading={false} label={undefined} />);
    expect(heard()).toBe("Pay groups loaded");
  });

  it("shows and says nothing when it's fast, and counts each load afresh", () => {
    const { rerender } = render(<Page />);
    after(150);
    rerender(<Page loading={false} />);
    after(10_000);
    expect(dimmed()).toBe(false);
    expect(heard()).toBe("");

    rerender(<Page />);
    after(150);
    expect(dimmed()).toBe(false);
  });

  it("forgets the last result when it loads again", () => {
    const { rerender } = render(<Page />);
    after(1000);
    rerender(<Page loading={false} />);
    rerender(<Page />);
    expect(heard()).toBe("");
    rerender(<Page loading={false} />);
    expect(heard()).toBe("");
  });
});
