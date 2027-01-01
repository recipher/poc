import { act, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { useAddressFilters } from ".";

/** Ana's page beside her list, whose loader answers when `load` is called. */
function open(...addresses: string[]) {
  const waiting: (() => void)[] = [];
  let slow = false;
  function Page() {
    const { search, change } = useAddressFilters();
    return (
      <>
        <p>Shows {search || "everything"}</p>
        <button onClick={() => change({ archived: true })}>Archived</button>
        <button onClick={() => change({ account: "a&b" })}>Account</button>
        <button onClick={() => change({ account: undefined, q: "" })}>
          Clear
        </button>
      </>
    );
  }
  const router = createMemoryRouter(
    [
      {
        path: "/workers/:id",
        Component: Page,
        HydrateFallback: () => null,
        loader: () =>
          slow
            ? new Promise<null>((done) => waiting.push(() => done(null)))
            : null,
      },
    ],
    { initialEntries: addresses },
  );
  render(<RouterProvider router={router} />);
  return {
    address: () =>
      router.state.location.pathname + router.state.location.search,
    back: () => act(() => router.navigate(-1)),
    slowly: () => {
      slow = true;
    },
    load: () =>
      act(async () => {
        for (const done of waiting.splice(0)) done();
        await Promise.resolve();
      }),
  };
}

const press = async (name: string) => {
  const button = await screen.findByRole("button", { name });
  await act(async () => {
    fireEvent.click(button);
    await Promise.resolve();
  });
};

describe("useAddressFilters", () => {
  it("keeps filters in the address, with the record open, back on the first page", async () => {
    const page = open("/workers/ana?q=smith&page=3&size=5");

    await press("Archived");
    expect(page.address()).toBe("/workers/ana?q=smith&size=5&archived");
    await press("Account");
    expect(page.address()).toBe(
      "/workers/ana?q=smith&size=5&archived&account=a%26b",
    );

    await press("Clear");
    expect(page.address()).toBe("/workers/ana?size=5&archived");
  });

  it("replaces the history entry, so that going back leaves the list", async () => {
    const page = open("/workers/ben", "/workers/ana");
    await press("Archived");
    await press("Account");

    await page.back();

    expect(page.address()).toBe("/workers/ben");
  });

  it("shows a change before the list has loaded, and adds the next to it", async () => {
    const page = open("/workers/ana");
    await screen.findByText("Shows everything");
    page.slowly();

    await press("Archived");
    expect(screen.getByText("Shows ?archived")).toBeInTheDocument();
    expect(page.address()).toBe("/workers/ana");
    await press("Account");
    await page.load();

    expect(page.address()).toBe("/workers/ana?archived&account=a%26b");
  });
});
