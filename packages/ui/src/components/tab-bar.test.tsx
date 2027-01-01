import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TabBar, type Tab } from "./tab-bar";

function RouterLink({
  href,
  ...props
}: { href: string } & React.ComponentProps<"a">) {
  return <a data-router="stub" href={href} {...props} />;
}

function renderTabBar(tabs: Tab[]) {
  render(
    <TabBar
      label="Worker"
      tabs={tabs}
      renderLink={(props) => <RouterLink {...props} />}
    />,
  );
  return within(screen.getByRole("navigation", { name: "Worker" }));
}

describe("TabBar", () => {
  it("links each tab to its page, marking the current one", () => {
    const bar = renderTabBar([
      { label: "Profile", href: "/workers/1", current: true },
      { label: "Notes", href: "/workers/1/notes", current: false },
    ]);

    const profile = bar.getByRole("link", { name: "Profile" });
    expect(profile).toHaveAttribute("href", "/workers/1");
    expect(profile).toHaveAttribute("aria-current", "page");
    expect(profile).toHaveAttribute("data-router", "stub");
    const notes = bar.getByRole("link", { name: "Notes" });
    expect(notes).toHaveAttribute("href", "/workers/1/notes");
    expect(notes).not.toHaveAttribute("aria-current");
    expect(notes).not.toHaveAttribute("aria-disabled");
  });

  it("counts what's behind a tab, unless there's nothing", () => {
    const bar = renderTabBar([
      { label: "Requests", href: "/requests", current: true, count: 3 },
      { label: "Notes", href: "/notes", current: false, count: 0 },
    ]);

    expect(bar.getByRole("link", { name: "Requests 3" })).toBeInTheDocument();
    expect(bar.getByRole("link", { name: "Notes" }).textContent).toBe("Notes");
  });

  it("shows a disabled tab greyed, as text that can't be followed or focused", () => {
    const bar = renderTabBar([
      { label: "Leave", disabled: true },
      { label: "Absence", disabled: true },
    ]);

    expect(bar.queryAllByRole("link")).toHaveLength(0);
    const leave = bar.getByText("Leave");
    expect(leave.tagName).toBe("SPAN");
    expect(leave).toHaveAttribute("aria-disabled", "true");
    expect(leave).not.toHaveAttribute("href");
    expect(leave).not.toHaveAttribute("tabindex");
    expect(leave).toHaveClass("text-muted-foreground/50");
  });

  it("needs no link when every tab is disabled", () => {
    render(
      <TabBar
        label="Worker"
        tabs={[
          { label: "Leave", disabled: true },
          { label: "Absence", disabled: true },
        ]}
      />,
    );
    const bar = within(screen.getByRole("navigation", { name: "Worker" }));

    expect(bar.queryAllByRole("link")).toHaveLength(0);
    expect(bar.getByText("Leave")).toHaveAttribute("aria-disabled", "true");
    expect(bar.getByText("Absence")).toHaveAttribute("aria-disabled", "true");
  });

  it("links the tabs that aren't disabled beside one that is", () => {
    const bar = renderTabBar([
      { label: "Profile", href: "/workers/1", current: true },
      { label: "Leave", disabled: true },
    ]);

    expect(bar.getAllByRole("link")).toHaveLength(1);
    expect(bar.getByRole("link", { name: "Profile" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(bar.getByText("Leave")).toHaveAttribute("aria-disabled", "true");
  });

  it("keeps tabs on one line and scrolls horizontally over a full-width divider", () => {
    renderTabBar([
      { label: "Pay groups", href: "/entities/1", current: true },
      { label: "Overseas basis", href: "/entities/1/overseas", current: false },
      { label: "Legal Entities", disabled: true },
    ]);

    const nav = screen.getByRole("navigation", { name: "Worker" });
    expect(nav.parentElement).toHaveClass("border-b");
    expect(nav).toHaveClass("overflow-x-auto", "-mb-px");
    expect(nav).not.toHaveClass("border-b");

    for (const tab of [
      within(nav).getByRole("link", { name: "Pay groups" }),
      within(nav).getByRole("link", { name: "Overseas basis" }),
      within(nav).getByText("Legal Entities"),
    ]) {
      expect(tab).toHaveClass("shrink-0", "whitespace-nowrap");
      expect(tab).not.toHaveClass("-mb-px");
    }
  });
});
