import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { TabLinkProps } from "@poc/ui/components/tab-bar";

import { AppHeader, type AppSection, sectionsAt } from "./app-header";
import { StatusPage } from "./status-page";

/** A plain `<a>`, standing in for the router's link. */
const renderLink = ({ href, ...props }: TabLinkProps) => (
  <a href={href} {...props} />
);

const sections: AppSection[] = [
  { label: "My time off", href: "/", current: false },
  { label: "Team", href: "/team?q=ana", current: true },
  { label: "Policies", href: "/policies", current: false },
];

describe("AppHeader", () => {
  it("shows the App's label as the page's heading", () => {
    render(<AppHeader label="Worker" />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeInTheDocument();
  });

  it("links to each Section in a Sections nav, marking the current one", () => {
    render(
      <AppHeader label="Time" sections={sections} renderLink={renderLink} />,
    );

    const nav = within(screen.getByRole("navigation", { name: "Sections" }));
    const links = nav.getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "My time off",
      "Team",
      "Policies",
    ]);
    expect(nav.getByRole("link", { name: "Team" })).toHaveAttribute(
      "href",
      "/team?q=ana",
    );
    expect(nav.getByRole("link", { name: "Team" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(nav.getByRole("link", { name: "Policies" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("draws no Sections nav for one Section", () => {
    render(
      <AppHeader
        label="Time"
        sections={[{ label: "My time off", href: "/", current: true }]}
        renderLink={renderLink}
      />,
    );

    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("draws no Sections nav for none", () => {
    render(<AppHeader label="Time" sections={[]} renderLink={renderLink} />);

    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("shows its action", () => {
    render(
      <AppHeader
        label="Worker"
        action={<a href="/workers/new">Add worker</a>}
      />,
    );

    expect(
      within(screen.getByRole("banner")).getByRole("link", {
        name: "Add worker",
      }),
    ).toHaveAttribute("href", "/workers/new");
  });

  it("reads its action beside its heading, before its Sections", () => {
    render(
      <AppHeader
        label="Legal Entities"
        sections={sections}
        renderLink={renderLink}
        action={<a href="/entities/new">Add legal entity</a>}
      />,
    );

    const header = screen.getByRole("banner");
    const action = within(header).getByRole("link", {
      name: "Add legal entity",
    });
    expect(
      screen
        .getByRole("heading", { level: 1 })
        .compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      action.compareDocumentPosition(
        within(header).getByRole("navigation", { name: "Sections" }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("draws nothing beside the heading without Sections or action", () => {
    render(<AppHeader label="Home" />);

    const header = screen.getByRole("banner");
    expect(header).toHaveTextContent(/^Home$/);
    expect(within(header).queryByRole("navigation")).not.toBeInTheDocument();
    expect(within(header).queryByRole("link")).not.toBeInTheDocument();
    expect(within(header).queryByRole("button")).not.toBeInTheDocument();
  });

  it("sets its heading as the status page sets its own, the same distance in from the top and left", () => {
    const { container: loaded } = render(<AppHeader label="Worker" />);
    const { container: error } = render(
      <StatusPage error={{ status: 404 }} app="Worker" />,
    );
    const ours = loaded.querySelector("h1")!;
    const theirs = error.querySelector("h1")!;

    const type = (heading: Element) => {
      const { fontSize, lineHeight, fontWeight, letterSpacing } =
        getComputedStyle(heading);
      return { fontSize, lineHeight, fontWeight, letterSpacing };
    };
    // 1.75rem, 1.2, 600 and -0.02em, at jsdom's 16px rem.
    expect(type(ours)).toEqual({
      fontSize: "28px",
      lineHeight: "33.6px",
      fontWeight: "600",
      letterSpacing: "-0.56px",
    });
    expect(type(theirs)).toEqual(type(ours));

    // Each heading's top and bottom (to the line) from its row's padding,
    // and its left from the App header's or the row's.
    const inset = (row: Element, left: Element) => ({
      top: getComputedStyle(row).paddingTop,
      bottom: getComputedStyle(row).paddingBottom,
      left: getComputedStyle(left).paddingLeft,
    });
    expect(inset(ours.parentElement!, ours.closest("header")!)).toEqual({
      top: "24px",
      bottom: "16px",
      left: "24px",
    });
    expect(inset(theirs.parentElement!, theirs.parentElement!)).toEqual(
      inset(ours.parentElement!, ours.closest("header")!),
    );
  });
});

describe("sectionsAt", () => {
  const entries = [
    { label: "Legal Entities", path: "/entities", keep: (s: string) => s },
    { label: "Schedules", path: "/schedules", keep: () => "?q=kept" },
    { label: "Settings", path: "/settings" },
  ];

  it("marks the Section the page is in, a page below it included", () => {
    const { sections, current } = sectionsAt(entries, {
      pathname: "/entities/42/changes",
      search: "?q=acme",
    });

    expect(sections.map(({ current }) => current)).toEqual([
      true,
      false,
      false,
    ]);
    expect(current).toBe(entries[0]);
  });

  it("keeps the current Section's query, and gives the others none", () => {
    const { sections } = sectionsAt(entries, {
      pathname: "/schedules",
      search: "?q=acme",
    });

    expect(sections.map(({ href }) => href)).toEqual([
      "/entities",
      "/schedules?q=kept",
      "/settings",
    ]);
  });

  it("keeps no query for a Section that keeps none", () => {
    const { sections } = sectionsAt(entries, {
      pathname: "/settings",
      search: "?tab=x",
    });

    expect(sections[2]).toEqual({
      label: "Settings",
      href: "/settings",
      current: true,
    });
  });

  it("doesn't take a path that only starts the same for a page in it", () => {
    const { current } = sectionsAt(entries, {
      pathname: "/settingsx",
      search: "",
    });

    expect(current).toBeUndefined();
  });
});
