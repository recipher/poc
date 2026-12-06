import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Pager } from "./pager";

/**
 * A router's link, standing in for React Router's or Next.js's: like them,
 * it passes on the props `asChild` adds.
 */
function RouterLink(props: React.ComponentProps<"a">) {
  return <a data-router="stub" {...props} />;
}

function renderPager(page: number, pages: number) {
  render(
    <Pager
      page={page}
      pages={pages}
      href={(to) => `/list?page=${to}`}
      renderLink={(props) => <RouterLink {...props} />}
    />,
  );
  return within(screen.getByRole("navigation", { name: "Pages" }));
}

describe("Pager", () => {
  it("is a Pages landmark saying which page of how many", () => {
    const pager = renderPager(2, 5);

    expect(pager.getByText("Page 2 of 5")).toBeInTheDocument();
  });

  it("links to the pages either side, through the router's link", () => {
    const pager = renderPager(2, 5);

    const previous = pager.getByRole("link", { name: "Previous page" });
    const next = pager.getByRole("link", { name: "Next page" });
    expect(previous).toHaveAttribute("href", "/list?page=1");
    expect(next).toHaveAttribute("href", "/list?page=3");
    for (const link of [previous, next]) {
      expect(link).toHaveAttribute("data-router", "stub");
      expect(link).toHaveAttribute("data-variant", "outline");
      expect(link.querySelector("svg")).not.toBeNull();
    }
  });

  it("disables Previous on the first page", () => {
    const first = renderPager(1, 3);
    expect(first.getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(first.getByRole("link", { name: "Next page" })).toBeInTheDocument();
  });

  it("disables Next on the last page", () => {
    const last = renderPager(3, 3);
    expect(last.getByRole("link", { name: "Previous page" })).toBeVisible();
    expect(last.getByRole("button", { name: "Next page" })).toBeDisabled();
  });

  it("shows Page 1 of 1, with both ends disabled, when everything fits", () => {
    const pager = renderPager(1, 1);

    expect(pager.getByText("Page 1 of 1")).toBeInTheDocument();
    expect(pager.queryAllByRole("link")).toEqual([]);
    expect(pager.getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(pager.getByRole("button", { name: "Next page" })).toBeDisabled();
  });
});
