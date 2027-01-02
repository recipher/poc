import { UsersIcon } from "@heroicons/react/20/solid";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BesideListProvider } from "../lib/beside-list";
import type { Noun } from "../lib/noun";
import {
  CouldntLoad,
  messageIn,
  NoMatch,
  NothingChosen,
  NothingYet,
  RecordNotFound,
} from "./empty-state";

const worker: Noun = { one: "Worker", many: "Workers", a: "a", it: "they" };
const account: Noun = { one: "Account", many: "Accounts", a: "an", it: "it" };

/** Everything the message says, its button's label last. */
const said = () =>
  [...document.querySelectorAll("h2, p, button, a")].map(
    (each) => each.textContent,
  );

describe("NoMatch", () => {
  it.each([
    [
      "a search",
      { query: " smith " },
      ["No Workers match", "You searched for “smith”.", "Clear search"],
    ],
    [
      "filters",
      { filters: ["EOR", "Portugal"] },
      ["No Workers match", "Filters in use: EOR, Portugal.", "Clear filters"],
    ],
    [
      "both",
      { query: "smith", filters: ["EOR", "Portugal"] },
      [
        "No Workers match",
        "You searched for “smith”, with these filters: EOR, Portugal.",
        "Clear search and filters",
      ],
    ],
    [
      "only Show Archived",
      { filters: ["Archived"] },
      ["No Archived Workers", "Clear filters"],
    ],
    [
      "Show Archived with a search and a filter",
      { query: "smith", filters: ["EOR", "Archived"] },
      [
        "No Workers match",
        "You searched for “smith”, with these filters: EOR, Archived.",
        "Clear search and filters",
      ],
    ],
  ])("names %s, and offers to clear it", (_, narrowed, words) => {
    const onClear = vi.fn();
    render(<NoMatch noun={worker} {...narrowed} onClear={onClear} />);

    expect(said()).toEqual(words);
    fireEvent.click(screen.getByRole("button"));
    expect(onClear).toHaveBeenCalledOnce();
  });
});

describe("NothingYet", () => {
  it("offers a User who can add one the way to", () => {
    render(
      <NothingYet
        icon={UsersIcon}
        noun={account}
        renderAdd={(props) => <a href="/accounts/new" {...props} />}
      />,
    );

    expect(said()).toEqual(["No Accounts yet", "Add an Account"]);
    expect(
      screen.getByRole("link", { name: "Add an Account" }),
    ).toHaveAttribute("href", "/accounts/new");
  });

  it("says what makes them appear to a User who can't", () => {
    render(
      <NothingYet
        icon={UsersIcon}
        noun={worker}
        line="Workers appear here once your HR teams cover them."
      />,
    );

    expect(said()).toEqual([
      "No Workers yet",
      "Workers appear here once your HR teams cover them.",
    ]);
  });

  it("leaves “yet” out of a list that's good to have empty", () => {
    render(
      <NothingYet
        icon={UsersIcon}
        noun={{ many: "requests" }}
        waiting="to decide"
      />,
    );

    expect(said()).toEqual(["No requests to decide"]);
  });
});

describe("NothingChosen", () => {
  it("asks for one, with its article", () => {
    render(<NothingChosen icon={UsersIcon} noun={account} />);

    expect(said()).toEqual(["Choose an Account"]);
  });
});

describe("CouldntLoad", () => {
  it("says so, and tries again when asked", () => {
    const onRetry = vi.fn();
    render(<CouldntLoad noun={worker} onRetry={onRetry} />);

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(said()).toEqual([
      "Couldn’t load Workers",
      "Something went wrong. Try again in a moment.",
      "Try again",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("is one line for part of a page", () => {
    render(<CouldntLoad part noun={{ many: "Notes" }} onRetry={() => {}} />);

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(said()).toEqual(["Couldn’t load Notes.", "Try again"]);
  });

  it.each([false, true])(
    "can't be asked again while it's trying (part: %s)",
    (part) => {
      render(
        <CouldntLoad part={part} noun={worker} retrying onRetry={() => {}} />,
      );

      expect(screen.getByRole("button", { name: "Try again" })).toBeDisabled();
    },
  );
});

describe("Focus, once CouldntLoad has gone", () => {
  function Page({ failed }: { failed: boolean }) {
    return (
      <main>{failed && <CouldntLoad noun={worker} onRetry={() => {}} />}</main>
    );
  }

  it("moves to the page, if trying again worked", () => {
    const { rerender } = render(<Page failed />);
    const again = screen.getByRole("button", { name: "Try again" });
    again.focus();
    fireEvent.click(again);
    rerender(<Page failed={false} />);

    expect(screen.getByRole("main")).toHaveFocus();
  });

  it("is left alone if it was never asked to", () => {
    const { rerender } = render(<Page failed />);
    rerender(<Page failed={false} />);

    expect(document.body).toHaveFocus();
  });
});

describe("RecordNotFound", () => {
  it("gives both possible causes, as the pane's heading", () => {
    render(
      <BesideListProvider value>
        <RecordNotFound icon={UsersIcon} noun={worker} />
      </BesideListProvider>,
    );

    expect(
      screen.getByRole("heading", { name: "Worker not found" }),
    ).toBeInTheDocument();
    expect(said()).toEqual([
      "Worker not found",
      "The link may be wrong, or you may not have access. Choose another from the list.",
    ]);
  });

  it("points at no list where there's none", () => {
    render(<RecordNotFound icon={UsersIcon} noun={worker} />);

    expect(said()).toEqual([
      "Worker not found",
      "The link may be wrong, or you may not have access.",
    ]);
  });
});

describe("messageIn", () => {
  it("is the title of the message drawn, for a screen reader", () => {
    const { container } = render(<NoMatch noun={worker} onClear={() => {}} />);
    expect(messageIn(container)).toBe("No Workers match");
  });

  it("is nothing for rows, or for an alert, which says itself", () => {
    const { container, rerender } = render(<ul />);
    expect(messageIn(container)).toBe("");
    rerender(<CouldntLoad noun={worker} onRetry={() => {}} />);
    expect(messageIn(container)).toBe("");
  });
});
