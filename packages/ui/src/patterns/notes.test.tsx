import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Notes } from "./notes";

const written = [
  {
    id: "2",
    by: { name: "Bob" },
    at: new Date("2027-03-15T07:00:00Z"),
    text: "Keys:\n<b>front</b> door",
  },
  {
    id: "1",
    by: { name: "Alice" },
    at: new Date("2026-01-05T09:00:00Z"),
    text: "Prefers early starts.",
  },
];

type Props = React.ComponentProps<typeof Notes>;

const onSubmit = vi.fn<(text: FormDataEntryValue | null) => void>();

const form: NonNullable<Props["form"]> = {
  adding: false,
  added: 0,
  renderForm: (props) => (
    <form
      {...props}
      onSubmit={(event) => {
        props.onSubmit?.(event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        onSubmit(new FormData(event.currentTarget).get("text"));
      }}
    />
  ),
};

function Page(props: Partial<Props>) {
  return (
    <Notes
      notes={written}
      page={1}
      pages={2}
      size={10}
      total={12}
      href={(page) => `/?page=${page}`}
      renderLink={(link) => <a {...link} />}
      {...props}
    />
  );
}

const box = () => screen.getByRole("textbox", { name: "Add a Note" });
const add = () => screen.getByRole("button", { name: "Add Note" });
const type = (value: string) => fireEvent.change(box(), { target: { value } });

describe("the list of Notes", () => {
  it("shows each Note's Author, its text as typed, and when it was added", () => {
    vi.useFakeTimers({ now: new Date("2027-03-15T10:00:00Z") });
    render(<Page />);
    vi.useRealTimers();

    const list = screen.getByRole("list", { name: "Notes" });
    const [newest, oldest] = within(list).getAllByRole("listitem");
    expect(newest).toHaveTextContent("Bob");
    expect(newest.querySelector("p")!.textContent).toBe(
      "Keys:\n<b>front</b> door",
    );
    expect(within(newest).getByText("3 hours ago")).toHaveAttribute(
      "title",
      expect.stringMatching(/^15 Mar 2027, \d\d:00$/),
    );
    expect(oldest).toHaveTextContent("Alice");
  });

  it("links to the pages either side", () => {
    render(<Page />);

    const pages = screen.getByRole("navigation", { name: "Notes pages" });
    expect(
      within(pages).getByRole("link", { name: "Next page" }),
    ).toHaveAttribute("href", "/?page=2");
    expect(pages).toHaveTextContent("1 to 10 of 12");
  });

  it("says there are none yet, in place of the list and its pages", () => {
    render(<Page notes={[]} pages={1} total={0} />);

    expect(screen.getByText("No Notes yet")).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});

describe("the form", () => {
  it("isn't there for someone who can't add a Note", () => {
    render(<Page />);

    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add Note" })).toBeNull();
  });

  it("hands back what was typed", () => {
    render(<Page form={form} />);

    type("Call back on Monday.");
    fireEvent.click(add());

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith("Call back on Monday.");
  });

  it.each([
    ["nothing but spaces", " \n ", "Enter a Note"],
    [
      "more than 2,000 characters",
      "x".repeat(2001),
      "Keep the Note to 2,000 characters or fewer",
    ],
  ])("refuses %s, going back to the box", (_, text, error) => {
    onSubmit.mockClear();
    render(<Page form={form} />);

    type(text);
    fireEvent.click(add());

    expect(onSubmit).not.toHaveBeenCalled();
    expect(box()).toHaveAccessibleDescription(error);
    expect(box()).toHaveFocus();
  });

  it("shows what the server refused, and why", () => {
    render(
      <Page
        form={{
          ...form,
          invalid: { errors: { text: "Enter a Note" }, values: { text: " " } },
        }}
      />,
    );

    expect(box()).toHaveValue(" ");
    expect(box()).toHaveAccessibleDescription("Enter a Note");
  });

  it("can't be sent twice, and keeps its button's label while it adds", () => {
    render(<Page form={{ ...form, adding: true }} />);

    expect(add()).toBeDisabled();
  });

  it("starts again once a Note is added, with focus back in the box", () => {
    // False in jsdom while nothing on the page has focus.
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const { rerender } = render(<Page form={form} />);
    type("Call back on Monday.");
    add().focus();

    rerender(<Page form={{ ...form, adding: true }} />);
    expect(box()).toHaveFocus();
    rerender(<Page form={{ ...form, added: 1 }} />);

    expect(box()).toHaveValue("");
    expect(box()).toHaveFocus();
    vi.restoreAllMocks();
  });

  it("leaves focus where the User has moved it", () => {
    const page = (props: Partial<Props>) => (
      <>
        <input aria-label="Search" />
        <Page {...props} />
      </>
    );
    const { rerender } = render(page({ form: { ...form, adding: true } }));
    const search = screen.getByRole("textbox", { name: "Search" });
    search.focus();

    rerender(page({ form: { ...form, added: 1 } }));

    expect(search).toHaveFocus();
  });

  it("keeps what was typed when adding fails", () => {
    const { rerender } = render(<Page form={form} />);
    type("Call back on Monday.");

    rerender(<Page form={{ ...form, adding: true }} />);
    rerender(<Page form={form} />);

    expect(box()).toHaveValue("Call back on Monday.");
  });
});
