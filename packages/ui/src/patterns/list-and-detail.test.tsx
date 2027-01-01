import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Noun } from "../lib/noun";
import { ListAndDetail } from "./list-and-detail";
import { RecordNotFound } from "./empty-state";

const noun: Noun = { one: "Worker", many: "Workers", a: "a", it: "they" };
const names = ["Ana Silva", "Ben Okafor", "Chloe Martin"];
const rows = names.map((title, at) => ({
  id: String(at),
  href: `/workers/${at}?page=2`,
  title,
  country: "PT" as const,
  details: ["Carpenter"],
  badges: <span>Active</span>,
}));

type Props = Partial<React.ComponentProps<typeof ListAndDetail>>;

/** Three of the second page's Workers, in an App whose router is its state. */
function Page({
  at: start = "/",
  children,
  ...props
}: Props & { at?: string }) {
  const [at, setAt] = useState(start);
  const selected = /^\/workers\/(\d)/.exec(at)?.[1];
  return (
    <ListAndDetail
      noun={noun}
      shows={selected ? "record" : "list"}
      selected={selected}
      backHref="/?page=2"
      search={{ query: "", onSearch: () => {} }}
      rows={rows}
      empty={null}
      paging={{
        page: 2,
        pages: 3,
        size: 3,
        total: 8,
        href: (page) => `/?page=${page}`,
      }}
      renderLink={({ href, ...link }, { keepScroll }) => (
        <a
          {...link}
          href={href}
          data-keep-scroll={keepScroll}
          onClick={(event) => {
            event.preventDefault();
            setAt(href);
          }}
        />
      )}
      {...props}
    >
      {children ??
        (selected ? (
          <h2>{names[Number(selected)]}</h2>
        ) : (
          <p>Choose a Worker</p>
        ))}
    </ListAndDetail>
  );
}

const list = () => within(screen.getByRole("region", { name: "Workers" }));
const record = () =>
  within(screen.getByRole("region", { name: "Selected Worker" }));
const row = (name: string) =>
  list().getByRole("link", { name: new RegExp(name) });

/** Presses a link as a keyboard does, with the focus on it. */
function press(element: HTMLElement) {
  act(() => element.focus());
  fireEvent.click(element);
}

describe("ListAndDetail", () => {
  it("lists the rows, and marks the one that's open", () => {
    render(<Page at="/workers/1" />);

    expect(list().getAllByRole("listitem")).toHaveLength(3);
    expect(row("Ben Okafor")).toHaveAttribute("aria-current", "page");
    expect(row("Ana Silva")).not.toHaveAttribute("aria-current");
    expect(row("Ana Silva")).toHaveTextContent("Ana SilvaCarpenterActive");
  });

  it("says which of the list is on the page, with the pages either side", () => {
    render(<Page />);

    const pages = within(list().getByRole("navigation", { name: "Pages" }));
    expect(pages.getByText("4 to 6 of 8")).toBeInTheDocument();
    expect(pages.getByRole("link", { name: "Previous page" })).toHaveAttribute(
      "href",
      "/?page=1",
    );
    const next = pages.getByRole("link", { name: "Next page" });
    expect(next).toHaveAttribute("href", "/?page=3");
    expect(next).toHaveAttribute("data-keep-scroll", "true");
    expect(row("Ana Silva")).toHaveAttribute("data-keep-scroll", "false");
  });

  it("links back to the list, and steps through the loaded page", () => {
    render(<Page at="/workers/1" />);

    expect(
      record().getByRole("link", { name: "Back to Workers" }),
    ).toHaveAttribute("href", "/?page=2");
    expect(record().getByText("5 of 8")).toBeInTheDocument();
    fireEvent.click(record().getByRole("link", { name: "Next Worker" }));

    expect(
      record().getByRole("heading", { name: "Chloe Martin" }),
    ).toBeInTheDocument();
    expect(record().getByText("6 of 8")).toBeInTheDocument();
    // The third page has more, but it isn't loaded.
    expect(
      record().getByRole("button", { name: "Next Worker" }),
    ).toBeDisabled();
    expect(
      record().getByRole("link", { name: "Previous Worker" }),
    ).toHaveAttribute("href", "/workers/1?page=2");
  });

  it("gives no place to a record that isn't on the loaded page", () => {
    render(<Page shows="record" selected="elsewhere" />);

    expect(
      record().getByRole("link", { name: "Back to Workers" }),
    ).toBeInTheDocument();
    expect(record().queryByText(/ of 8/)).toBeNull();
    expect(record().queryByLabelText("Next Worker")).toBeNull();
  });

  it("doesn't step away from a form, which would lose what's typed", () => {
    render(<Page shows="form" selected="1" />);

    expect(row("Ben Okafor")).toHaveAttribute("aria-current", "page");
    expect(
      record().getByRole("link", { name: "Back to Workers" }),
    ).toBeInTheDocument();
    expect(record().queryByLabelText("Next Worker")).toBeNull();
  });

  it("counts every row of a list with no pages", () => {
    render(<Page at="/workers/1" paging={undefined} />);

    expect(list().queryByRole("navigation")).toBeNull();
    expect(record().getByText("2 of 3")).toBeInTheDocument();
  });

  it("shows the message in place of the rows and their paging", () => {
    render(<Page rows={[]} empty={<p>No Workers yet</p>} />);

    expect(list().getByText("No Workers yet")).toBeInTheDocument();
    expect(list().queryByRole("list")).toBeNull();
    expect(list().queryByRole("navigation")).toBeNull();
  });

  it("names each group of rows", () => {
    render(
      <Page
        rows={rows.map((each, at) => ({
          ...each,
          group: at < 2 ? "Acme" : "Brightside",
        }))}
      />,
    );

    const acme = within(list().getByRole("list", { name: "Acme" }));
    expect(acme.getAllByRole("listitem")).toHaveLength(2);
    expect(
      list().getByRole("heading", { name: "Brightside" }),
    ).toBeInTheDocument();
  });

  it("draws a row with no address, such as an invitation, without a link", () => {
    render(
      <Page
        rows={[
          {
            id: "a",
            title: "ana@example.com",
            badges: <button>Remove</button>,
          },
          ...rows,
        ]}
        at="/workers/0"
      />,
    );

    expect(list().getAllByRole("listitem")).toHaveLength(4);
    expect(list().queryByRole("link", { name: /ana@/ })).toBeNull();
    // So it isn't stepped to.
    expect(
      record().getByRole("button", { name: "Previous Worker" }),
    ).toBeDisabled();
  });

  it("tells a record that isn't found that there's a list beside it", () => {
    render(
      <Page shows="record">
        <RecordNotFound icon={() => null} noun={noun} />
      </Page>,
    );

    expect(
      screen.getByText(/Choose another from the list\.$/),
    ).toBeInTheDocument();
  });
});

describe("ListAndDetail’s focus", () => {
  beforeEach(() => {
    // Without it, jsdom takes a document whose focus is on its body for one
    // in a window that's not in use.
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    document.head.querySelector("style")?.remove();
  });
  /** What's hidden at this width, as jsdom has no Tailwind. */
  function onAPhone() {
    const style = document.createElement("style");
    style.textContent = ".hidden { display: none }";
    document.head.append(style);
  }

  it("stays on the row that opens a record beside the list", () => {
    render(<Page />);
    press(row("Ben Okafor"));

    expect(row("Ben Okafor")).toHaveFocus();
  });

  it("goes to the record that takes the list's place, and back to its row", () => {
    onAPhone();
    render(<Page />);
    press(row("Ben Okafor"));
    expect(
      screen.getByRole("region", { name: "Selected Worker" }),
    ).toHaveFocus();

    press(record().getByRole("link", { name: "Next Worker" }));
    press(record().getByRole("link", { name: "Back to Workers" }));
    expect(row("Chloe Martin")).toHaveFocus();
  });

  it("goes to the list when the record left has no row", () => {
    onAPhone();
    render(<Page at="/workers/1" rows={rows.slice(0, 1)} />);
    press(record().getByRole("link", { name: "Back to Workers" }));

    expect(screen.getByRole("region", { name: "Workers" })).toHaveFocus();
  });

  it("stays on a step until the last, then goes to the record", () => {
    onAPhone();
    render(<Page at="/workers/0" />);
    press(record().getByRole("link", { name: "Next Worker" }));
    expect(record().getByRole("link", { name: "Next Worker" })).toHaveFocus();
    press(record().getByRole("link", { name: "Next Worker" }));

    expect(
      screen.getByRole("region", { name: "Selected Worker" }),
    ).toHaveFocus();
  });

  it("goes to the list when what held it there is gone", () => {
    function Cleared() {
      const [cleared, setCleared] = useState(false);
      return (
        <Page
          at="/workers/1"
          rows={cleared ? rows : []}
          empty={<button onClick={() => setCleared(true)}>Clear search</button>}
        />
      );
    }
    render(<Cleared />);
    press(screen.getByRole("button", { name: "Clear search" }));

    expect(screen.getByRole("region", { name: "Workers" })).toHaveFocus();
  });

  it("isn't taken from the Shell, or from a page that has just loaded", () => {
    onAPhone();
    vi.mocked(document.hasFocus).mockReturnValue(false);
    const { rerender } = render(<Page shows="record" selected="1" />);
    expect(document.body).toHaveFocus();
    rerender(<Page shows="list" selected={undefined} />);

    expect(document.body).toHaveFocus();
  });
});
