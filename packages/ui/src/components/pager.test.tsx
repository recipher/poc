import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Pager } from "./pager";

function RouterLink(props: React.ComponentProps<"a">) {
  return <a data-router="stub" {...props} />;
}

/** 48 rows, 10 to a page, unless it says otherwise. */
function renderPager(given: Partial<React.ComponentProps<typeof Pager>> = {}) {
  render(
    <Pager
      page={2}
      pages={5}
      size={10}
      total={48}
      href={(to) => `/list?page=${to}`}
      renderLink={(props) => <RouterLink {...props} />}
      {...given}
    />,
  );
  return within(screen.getByRole("navigation", { name: "Pages" }));
}

describe("Pager", () => {
  it("is a Pages landmark saying which rows of how many", () => {
    const pager = renderPager();

    expect(pager.getByText("11 to 20 of 48")).toBeInTheDocument();
  });

  it("ends at the last row, on a last page that isn't full", () => {
    const pager = renderPager({ page: 5 });

    expect(pager.getByText("41 to 48 of 48")).toBeInTheDocument();
  });

  it("links to the pages either side, through the router's link", () => {
    const pager = renderPager();

    const previous = pager.getByRole("link", { name: "Previous page" });
    const next = pager.getByRole("link", { name: "Next page" });
    expect(previous).toHaveAttribute("href", "/list?page=1");
    expect(next).toHaveAttribute("href", "/list?page=3");
    for (const link of [previous, next]) {
      expect(link).toHaveAttribute("data-router", "stub");
      expect(link.querySelector("svg")).not.toBeNull();
    }
  });

  it("steps from the page asked for, ahead of the rows", () => {
    const pager = renderPager({ page: 2, asked: 4 });

    expect(pager.getByText("11 to 20 of 48")).toBeInTheDocument();
    expect(pager.getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/list?page=5",
    );
  });

  it("disables Previous on the first page", () => {
    const first = renderPager({ page: 1 });
    expect(first.getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(first.getByRole("link", { name: "Next page" })).toBeInTheDocument();
  });

  it("disables Next on the last page", () => {
    const last = renderPager({ page: 5 });
    expect(last.getByRole("link", { name: "Previous page" })).toBeVisible();
    expect(last.getByRole("button", { name: "Next page" })).toBeDisabled();
  });

  it("still says how many, with both ends disabled, when everything fits", () => {
    const pager = renderPager({ page: 1, pages: 1, total: 4 });

    expect(pager.getByText("1 to 4 of 4")).toBeInTheDocument();
    expect(pager.queryAllByRole("link")).toEqual([]);
    expect(pager.getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(pager.getByRole("button", { name: "Next page" })).toBeDisabled();
  });

  it("isn't there for an empty list, whose message says so", () => {
    render(
      <Pager
        page={1}
        pages={1}
        size={10}
        total={0}
        href={() => "/list"}
        renderLink={(props) => <RouterLink {...props} />}
      />,
    );

    expect(screen.queryByRole("navigation")).toBeNull();
  });
});
