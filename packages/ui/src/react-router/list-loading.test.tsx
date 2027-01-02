import { act, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { useAddressFilters, useListLoading } from ".";

/** As an App reads them: the filters that choose the rows, without `tab`. */
const listed = (search: string) => {
  const params = new URLSearchParams(search);
  return { q: params.get("q") ?? "", archived: params.has("archived") };
};

/** A list at `address`, whose loader answers the next navigation on `load`. */
async function open(address: string) {
  let answer = () => {};
  let slow = false;
  function List() {
    const { search, change } = useAddressFilters();
    const loading = useListLoading(search, listed);
    return (
      <>
        <p>{loading ? "Loading" : "Loaded"}</p>
        <button onClick={() => change({ archived: true })}>Archived</button>
      </>
    );
  }
  const router = createMemoryRouter(
    [
      {
        path: "/workers/:id?",
        Component: List,
        HydrateFallback: () => null,
        loader: () =>
          slow
            ? new Promise<null>((done) => (answer = () => done(null)))
            : null,
      },
    ],
    { initialEntries: [address] },
  );
  render(<RouterProvider router={router} />);
  await screen.findByText("Loaded");
  slow = true;
  return {
    go: (to: string) =>
      act(async () => {
        void router.navigate(to);
        await Promise.resolve();
      }),
    load: () =>
      act(async () => {
        answer();
        await Promise.resolve();
      }),
  };
}

const shows = (text: string) =>
  expect(screen.getByText(text)).toBeInTheDocument();

describe("useListLoading", () => {
  it("is loading from a filter's change until its rows arrive", async () => {
    const page = await open("/workers");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Archived" }));
      await Promise.resolve();
    });
    shows("Loading");

    await page.load();
    shows("Loaded");
  });

  it("isn't while a record opens, with the same list beside it", async () => {
    const page = await open("/workers?q=smith");

    await page.go("/workers/ana?q=smith");
    shows("Loaded");
  });

  it("isn't for a change the App's list doesn't ask for, or one written another way", async () => {
    const page = await open("/workers?q=smith&archived");

    await page.go("/workers?archived=&q=smith&tab=notes");
    shows("Loaded");
  });
});
