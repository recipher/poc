import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Noun } from "../lib/noun";
import { InnerListAndDetail, ListAndDetail } from "./list-and-detail";
import { CouldntLoad, NoMatch, RecordNotFound } from "./empty-state";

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

  it("links a group's heading, counts it, and ends it with what acts on it", () => {
    const waiting = {
      name: "Waits for you",
      href: "/?group=you",
      linkLabel: "Only what waits for you",
      count: 12,
      foot: <button>Approve 2</button>,
    };
    render(
      <Page
        rows={[
          { ...rows[0]!, group: waiting },
          // As an App makes it, anew for each row.
          { ...rows[1]!, group: { ...waiting } },
          { ...rows[2]!, group: "Others" },
        ]}
      />,
    );

    const heading = list().getByRole("heading", { name: /what waits for you/ });
    expect(heading).toHaveTextContent("Waits for you 12");
    expect(
      within(heading).getByRole("link", { name: "Only what waits for you" }),
    ).toHaveAttribute("href", "/?group=you");
    const group = list().getByRole("list", { name: "Waits for you" });
    expect(within(group).getAllByRole("listitem")).toHaveLength(2);
    expect(
      group.compareDocumentPosition(
        list().getByRole("button", { name: "Approve 2" }),
      ),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("puts a row's control beside its link, not in it", () => {
    const onTick = vi.fn();
    render(
      <Page
        rows={[
          {
            ...rows[0]!,
            control: (
              <input
                type="checkbox"
                aria-label="Choose Ana Silva"
                onChange={onTick}
              />
            ),
          },
        ]}
      />,
    );

    const box = list().getByRole("checkbox", { name: "Choose Ana Silva" });
    expect(row("Ana Silva")).not.toContainElement(box);
    fireEvent.click(box);
    expect(onTick).toHaveBeenCalledOnce();
    expect(screen.getByText("Choose a Worker")).toBeInTheDocument();
  });

  it("says what's about the whole list above its rows, or the message in their place", () => {
    const { rerender } = render(
      <Page notice={<p>One couldn’t be approved.</p>} />,
    );

    const notice = list().getByText("One couldn’t be approved.");
    expect(notice.compareDocumentPosition(row("Ana Silva"))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    rerender(
      <Page
        rows={[]}
        empty={<p>None</p>}
        notice={<p>One couldn’t be approved.</p>}
      />,
    );
    expect(list().getByText("One couldn’t be approved.")).toBeInTheDocument();
  });

  it("goes back from a record to the view that takes the list's place on a phone", () => {
    render(
      <Page
        at="/workers/1"
        phoneView={{ name: "Who’s off", content: <p>Nobody’s off</p> }}
      />,
    );

    expect(list().getByText("Nobody’s off")).toBeInTheDocument();
    expect(
      record().getByRole("link", { name: "Back to Who’s off" }),
    ).toHaveAttribute("href", "/?page=2");
    // The rows aren't what it was opened from.
    expect(record().queryByText(/ of 8/)).toBeNull();
    expect(record().queryByLabelText("Next Worker")).toBeNull();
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

  it("strikes a title through, still a link, with its state in words", () => {
    render(
      <Page
        rows={[{ ...rows[0]!, struckThrough: true, badges: "Removed" }]}
        paging={undefined}
      />,
    );

    expect(within(row("Ana Silva")).getByText("Ana Silva").tagName).toBe("S");
    expect(row("Ana Silva")).toHaveAttribute("href", "/workers/0?page=2");
    expect(row("Ana Silva")).toHaveAccessibleName(/Removed/);
  });

  it("says when a row is pointed at or focused, and when it's left", () => {
    const onHighlight = vi.fn();
    render(<Page rows={[{ ...rows[0]!, onHighlight }, rows[1]!]} />);

    fireEvent.pointerEnter(row("Ana Silva").closest("li")!);
    expect(onHighlight).toHaveBeenLastCalledWith(true);
    fireEvent.pointerLeave(row("Ana Silva").closest("li")!);
    expect(onHighlight).toHaveBeenLastCalledWith(false);
    act(() => row("Ana Silva").focus());
    expect(onHighlight).toHaveBeenLastCalledWith(true);
    act(() => row("Ben Okafor").focus());
    expect(onHighlight).toHaveBeenLastCalledWith(false);
    expect(onHighlight).toHaveBeenCalledTimes(4);
  });

  it("highlights every row it's asked to", () => {
    render(
      <Page
        rows={rows.map((each, at) => ({ ...each, highlighted: at !== 1 }))}
      />,
    );

    const highlighted = list()
      .getAllByRole("listitem")
      .map((item) => item.hasAttribute("data-highlighted"));
    expect(highlighted).toEqual([true, false, true]);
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

describe("a ListAndDetail that's loading", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const after = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const dimmed = (element: HTMLElement) =>
    element.closest("[data-dimmed]") !== null;
  const heard = () => list().getByRole("status").textContent;
  const paging = { page: 2, pages: 3, size: 3, total: 8 };
  const href = (page: number) => `/?page=${page}`;

  it("dims the rows and their count after 0.2 seconds, and nothing else", () => {
    render(<Page loading />);

    after(199);
    expect(dimmed(row("Ana Silva"))).toBe(false);
    after(1);
    expect(dimmed(row("Ana Silva"))).toBe(true);
    expect(dimmed(list().getByText("4 to 6 of 8"))).toBe(true);
    expect(dimmed(list().getByRole("searchbox"))).toBe(false);
    expect(dimmed(list().getByRole("link", { name: "Next page" }))).toBe(false);
    expect(dimmed(record().getByText("Choose a Worker"))).toBe(false);
  });

  it("opens an old row", () => {
    render(<Page loading />);
    after(1000);

    press(row("Ben Okafor"));

    expect(
      record().getByRole("heading", { name: "Ben Okafor" }),
    ).toBeInTheDocument();
  });

  it("has its paging buttons follow the page asked for, ahead of the rows", () => {
    const { rerender } = render(
      <Page loading paging={{ ...paging, asked: 3, href }} />,
    );

    expect(list().getByText("4 to 6 of 8")).toBeInTheDocument();
    expect(list().getByRole("link", { name: "Previous page" })).toHaveAttribute(
      "href",
      "/?page=2",
    );
    expect(list().getByRole("button", { name: "Next page" })).toBeDisabled();

    rerender(<Page loading paging={{ ...paging, asked: 1, href }} />);
    expect(
      list().getByRole("button", { name: "Previous page" }),
    ).toBeDisabled();
    expect(list().getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/?page=2",
    );
  });

  it("says that it's loading after 1 second, then which rows came", () => {
    const { rerender } = render(<Page loading />);

    after(999);
    expect(heard()).toBe("");
    after(1);
    expect(heard()).toBe("Loading Workers…");

    rerender(<Page paging={{ ...paging, page: 3, total: 9, href }} />);
    expect(heard()).toBe("7 to 9 of 9 Workers");
  });

  it("counts the rows of a list with no pages", () => {
    const { rerender } = render(<Page loading paging={undefined} />);
    after(1000);

    rerender(<Page paging={undefined} rows={rows.slice(0, 1)} />);
    expect(heard()).toBe("1 Worker");
  });

  it("says the message there is in place of rows, if it doesn't say itself", () => {
    const noMatch = <NoMatch noun={noun} query="zebra" onClear={() => {}} />;
    const { rerender } = render(<Page loading />);
    after(1000);
    rerender(<Page rows={[]} empty={noMatch} />);
    expect(heard()).toBe("No Workers match");

    rerender(<Page loading rows={[]} empty={noMatch} />);
    after(1000);
    expect(dimmed(list().getByText("No Workers match"))).toBe(true);
    rerender(
      <Page rows={[]} empty={<CouldntLoad noun={noun} onRetry={() => {}} />} />,
    );
    expect(list().getByRole("alert")).toBeInTheDocument();
    expect(heard()).toBe("");
  });

  it("says nothing when it's fast", () => {
    const { rerender } = render(<Page loading />);
    after(500);
    rerender(<Page />);
    after(10_000);
    expect(heard()).toBe("");
  });

  it("draws grey rows, as many as a page holds, only when none have come", () => {
    const grey = () => document.querySelectorAll("[data-slot=grey-row]");
    const { rerender } = render(
      <Page rows={{ count: 4, details: 1 }} paging={undefined} />,
    );

    after(199);
    expect(grey()).toHaveLength(0);
    after(1);
    expect(grey()).toHaveLength(4);
    expect(list().queryAllByRole("listitem")).toHaveLength(0);
    expect(list().getByRole("searchbox")).toBeInTheDocument();
    after(4800);
    expect(heard()).toBe("Loading Workers…");
    expect(
      list().getByText("This is taking longer than usual…"),
    ).toBeInTheDocument();

    rerender(<Page />);
    expect(grey()).toHaveLength(0);
    expect(heard()).toBe("4 to 6 of 8 Workers");
  });
});

const task: Noun = { one: "Task", many: "Tasks", a: "a", it: "it" };
const tasks = ["Plaster", "Paint", "Tile"].map((title, at) => ({
  id: String(at),
  href: `/workers/1/tasks/${at}`,
  title,
}));
const base = "/workers/1";

/** A Worker's Tasks, a list of its own beside the Workers. */
function TasksPage({
  at: start = base,
  ...props
}: { at?: string } & Partial<React.ComponentProps<typeof InnerListAndDetail>>) {
  const [at, setAt] = useState(start);
  const worker = /^\/workers\/(\d)/.exec(at)?.[1];
  const selected = /tasks\/(\d)/.exec(at)?.[1];
  const renderLink = ({ href, ...link }: { href: string }) => (
    <a
      {...link}
      href={href}
      onClick={(event) => {
        event.preventDefault();
        setAt(href);
      }}
    />
  );
  return (
    <ListAndDetail
      noun={noun}
      shows={worker ? "record" : "list"}
      selected={worker}
      backHref="/"
      rows={rows.map((each) => ({ ...each, href: `/workers/${each.id}` }))}
      empty={null}
      renderLink={renderLink}
    >
      {worker ? (
        <InnerListAndDetail
          noun={task}
          header={<h2>Ben Okafor</h2>}
          controls={<button>2027</button>}
          shows={selected ? "record" : "list"}
          selected={selected}
          backHref={base}
          views={{
            current: at.includes("calendar") ? "overview" : "list",
            list: { label: "List", href: base },
            overview: { label: "Calendar", href: `${base}?view=calendar` },
          }}
          overview={<a href="#1-june">1 June</a>}
          rows={tasks}
          empty={<p>No Tasks yet</p>}
          renderLink={renderLink}
          {...props}
        >
          {selected && <h3>{tasks[Number(selected)]!.title}</h3>}
        </InnerListAndDetail>
      ) : (
        <p>Choose a Worker</p>
      )}
    </ListAndDetail>
  );
}

const region = (name: string) => within(screen.getByRole("region", { name }));

describe("InnerListAndDetail", () => {
  it("draws its list beside the overview, once, until a record is open", () => {
    render(<TasksPage />);

    const tasks = region("Tasks");
    expect(
      tasks.getByRole("heading", { name: "Ben Okafor" }),
    ).toBeInTheDocument();
    expect(tasks.getAllByRole("listitem")).toHaveLength(3);
    expect(
      region("Calendar").getByRole("link", { name: "1 June" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("1 June")).toHaveLength(1);

    fireEvent.click(tasks.getByRole("link", { name: "Paint" }));
    expect(
      region("Selected Task").getByRole("heading", { name: "Paint" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("1 June")).toBeNull();
    expect(tasks.getByRole("link", { name: "Paint" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("links to each view, and marks the one shown", () => {
    render(<TasksPage at="/workers/1?view=calendar" />);

    const views = within(screen.getByRole("group", { name: "View" }));
    expect(views.getByRole("link", { name: "List" })).toHaveAttribute(
      "href",
      base,
    );
    expect(views.getByRole("link", { name: "Calendar" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("puts the view switch under the heading, and the controls under that", () => {
    render(<TasksPage />);

    const tasks = region("Tasks");
    const inOrder = [
      tasks.getByRole("heading", { name: "Ben Okafor" }),
      tasks.getByRole("group", { name: "View" }),
      tasks.getByRole("button", { name: "2027" }),
      tasks.getByRole("list"),
    ];
    for (const [at, each] of inOrder.slice(1).entries())
      expect(inOrder[at]!.compareDocumentPosition(each)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
  });

  it("keeps the chosen overview in its column beside a record, once", () => {
    render(
      <TasksPage
        shows="record"
        selected="1"
        views={{
          current: "overview",
          list: { label: "List", href: base },
          overview: { label: "Calendar", href: `${base}?view=calendar` },
        }}
      />,
    );

    expect(region("Tasks").getByText("1 June")).toBeInTheDocument();
    expect(screen.getAllByText("1 June")).toHaveLength(1);
  });

  it("goes back to its own list, and steps through its own records", () => {
    render(<TasksPage at="/workers/1/tasks/1" />);

    const record = region("Selected Task");
    expect(record.getByText("2 of 3")).toBeInTheDocument();
    expect(record.getByRole("link", { name: "Back to Tasks" })).toHaveAttribute(
      "href",
      base,
    );
    expect(record.getByRole("link", { name: "Next Task" })).toHaveAttribute(
      "href",
      "/workers/1/tasks/2",
    );
    expect(
      screen.getByRole("link", { name: "Back to Workers" }),
    ).toHaveAttribute("href", "/");
  });

  it("doesn't step away from a form", () => {
    render(<TasksPage shows="form" />);

    const form = region("Selected Task");
    expect(
      form.getByRole("link", { name: "Back to Tasks" }),
    ).toBeInTheDocument();
    expect(form.queryByLabelText("Next Task")).toBeNull();
  });

  it("shows the message in place of its rows", () => {
    render(<TasksPage rows={[]} />);

    expect(region("Tasks").getByText("No Tasks yet")).toBeInTheDocument();
  });
});

describe("an InnerListAndDetail that's loading", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const after = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const dimmed = (element: HTMLElement) =>
    element.closest("[data-dimmed]") !== null;
  const heard = () => region("Tasks").getByRole("status").textContent;

  it("dims its rows and its overview after 0.2 seconds, and nothing else", () => {
    render(<TasksPage loading />);
    const paint = region("Tasks").getByRole("link", { name: "Paint" });

    after(199);
    expect(dimmed(paint)).toBe(false);
    after(1);
    expect(dimmed(paint)).toBe(true);
    expect(dimmed(screen.getByText("1 June"))).toBe(true);
    expect(dimmed(region("Tasks").getByText("Ben Okafor"))).toBe(false);
    expect(dimmed(screen.getByRole("group", { name: "View" }))).toBe(false);
    expect(dimmed(row("Ben Okafor"))).toBe(false);
  });

  it("leaves the record that's open as it is", () => {
    render(<TasksPage at="/workers/1/tasks/1" loading />);
    after(1000);

    expect(dimmed(screen.getByRole("heading", { name: "Paint" }))).toBe(false);
  });

  it("says that it's loading after 1 second, then how many rows came", () => {
    const { rerender } = render(<TasksPage loading />);
    after(1000);
    expect(heard()).toBe("Loading Tasks…");

    rerender(<TasksPage rows={tasks.slice(0, 1)} />);
    expect(heard()).toBe("1 Task");
  });
});
