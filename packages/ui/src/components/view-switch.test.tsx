import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ViewSwitch } from "./view-switch";

function RouterLink({
  href,
  ...props
}: { href: string } & React.ComponentProps<"a">) {
  return <a data-router="stub" href={href} {...props} />;
}

describe("ViewSwitch", () => {
  it("links each view to its address, marking the current one", () => {
    render(
      <ViewSwitch
        label="Show pay runs as"
        current="list"
        views={[
          { value: "progress", label: "Progress", href: "/pay-runs" },
          { value: "list", label: "List", href: "/pay-runs?view=active" },
        ]}
        renderLink={(props) => <RouterLink {...props} />}
      />,
    );
    const group = within(
      screen.getByRole("group", { name: "Show pay runs as" }),
    );

    const list = group.getByRole("link", { name: "List" });
    expect(list).toHaveAttribute("href", "/pay-runs?view=active");
    expect(list).toHaveAttribute("aria-current", "page");
    expect(list).toHaveAttribute("data-router", "stub");
    const progress = group.getByRole("link", { name: "Progress" });
    expect(progress).toHaveAttribute("href", "/pay-runs");
    expect(progress).not.toHaveAttribute("aria-current");
  });

  it("chooses a view by button, pressing the current one", () => {
    const onChoose = vi.fn();
    render(
      <ViewSwitch
        label="View"
        current="month"
        views={[
          { value: "list", label: "List" },
          { value: "month", label: "Month" },
        ]}
        onChoose={onChoose}
      />,
    );
    const group = within(screen.getByRole("group", { name: "View" }));

    expect(group.queryAllByRole("link")).toHaveLength(0);
    expect(group.getByRole("button", { name: "Month" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const list = group.getByRole("button", { name: "List" });
    expect(list).toHaveAttribute("aria-pressed", "false");
    // Never submits a form it's in.
    expect(list).toHaveAttribute("type", "button");
    fireEvent.click(list);
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("list");
  });

  it("takes a label that isn't plain text", () => {
    render(
      <ViewSwitch
        label="View"
        current="entitlements"
        views={[
          { value: "entitlements", label: "Entitlements", href: "/" },
          {
            value: "carry-overs",
            label: (
              <>
                Carry-overs
                <span aria-hidden>2</span>
                <span className="sr-only">, 2 want a look</span>
              </>
            ),
            href: "/?view=carry-overs",
          },
        ]}
        renderLink={(props) => <RouterLink {...props} />}
      />,
    );

    expect(
      screen.getByRole("link", { name: "Carry-overs, 2 want a look" }),
    ).toHaveTextContent("Carry-overs2, 2 want a look");
  });

  it("is as wide as its views, or fills its container, the views sharing it", () => {
    const views = [
      { value: "all", label: "All" },
      { value: "administrators", label: "Administrators" },
    ] as const;
    const { rerender } = render(
      <ViewSwitch
        label="Show"
        current="all"
        views={views}
        onChoose={vi.fn()}
      />,
    );
    const group = screen.getByRole("group", { name: "Show" });
    expect(group).toHaveClass("w-fit");
    expect(screen.getByRole("button", { name: "All" })).not.toHaveClass(
      "flex-1",
    );

    rerender(
      <ViewSwitch
        label="Show"
        current="all"
        views={views}
        onChoose={vi.fn()}
        fill
      />,
    );
    expect(group).not.toHaveClass("w-fit");
    for (const button of screen.getAllByRole("button")) {
      expect(button).toHaveClass("flex-1");
    }
  });
});
