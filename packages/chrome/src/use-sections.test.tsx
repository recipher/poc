import { act, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, Link, Outlet, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { WhileLoading } from "@poc/ui/patterns/while-loading";

import { AppHeader } from "./components/app-header";
import { useSections } from "./use-sections";

const entries = [
  { label: "Team", path: "/team", keep: (search: string) => search },
  { label: "Policies", path: "/policies" },
];

/** An App of two Sections, whose pages load once `load` is called. */
function open(address: string) {
  const waiting: (() => void)[] = [];
  let slow = false;
  function Sections() {
    const { sections, current, loading } = useSections(entries);
    return (
      <>
        <AppHeader
          label="Time"
          sections={sections}
          renderLink={({ href, ...props }) => <Link to={href} {...props} />}
        />
        <WhileLoading loading={loading !== undefined} label={loading}>
          <p>In {current?.label ?? "neither"}</p>
          <Outlet />
        </WhileLoading>
      </>
    );
  }
  const loader = () =>
    slow ? new Promise<null>((done) => waiting.push(() => done(null))) : null;
  const router = createMemoryRouter(
    [
      {
        Component: Sections,
        HydrateFallback: () => null,
        children: ["/team", "/team/:id", "/policies", "/about"].map((path) => ({
          path,
          loader,
          Component: () => <p>Page</p>,
        })),
      },
    ],
    { initialEntries: [address] },
  );
  render(<RouterProvider router={router} />);
  const settled = async (start: () => void) =>
    act(async () => {
      start();
      await new Promise((done) => setTimeout(done));
    });
  return {
    slowly: () => {
      slow = true;
    },
    go: (to: string) => settled(() => void router.navigate(to)),
    load: () => settled(() => waiting.splice(0).forEach((done) => done())),
  };
}

const marked = () =>
  screen
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.textContent);
const dimmed = () => screen.getByText("Page").closest("[data-dimmed]") !== null;
const wait = (ms: number) =>
  act(() => new Promise<void>((done) => setTimeout(done, ms)));

describe("useSections", () => {
  it("marks the Section asked for at once, and dims the old page until it comes", async () => {
    const app = open("/team?q=ana");
    await screen.findByText("In Team");
    expect(screen.getByRole("link", { name: "Team" })).toHaveAttribute(
      "href",
      "/team?q=ana",
    );
    app.slowly();

    await app.go("/policies");
    expect(marked()).toEqual(["Policies"]);
    expect(screen.getByText("In Team")).toBeInTheDocument();
    expect(dimmed()).toBe(false);
    await waitFor(() => expect(dimmed()).toBe(true));

    await app.load();
    expect(screen.getByText("In Policies")).toBeInTheDocument();
    expect(marked()).toEqual(["Policies"]);
    expect(dimmed()).toBe(false);
  });

  it.each([
    ["a record", "/team/1"],
    ["a list", "/team?q=ana"],
    ["a page in no Section", "/about"],
  ])("dims nothing for %s that opens", async (_, to) => {
    const app = open("/team");
    await screen.findByText("In Team");
    app.slowly();

    await app.go(to);
    await wait(250);

    expect(marked()).toEqual(["Team"]);
    expect(dimmed()).toBe(false);
  });
});
