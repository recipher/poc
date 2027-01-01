import { act, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, useSubmit } from "react-router";
import { describe, expect, it } from "vitest";

import { useAddressFilters } from ".";

/** Ana's page beside her list, whose loader answers when `load` is called. */
function open(...addresses: string[]) {
  const waiting: (() => void)[] = [];
  let slow = false;
  function Page() {
    const { search, change } = useAddressFilters();
    const submit = useSubmit();
    return (
      <>
        <p>Shows {search || "everything"}</p>
        <button onClick={() => change({ archived: true })}>Archived</button>
        <button onClick={() => change({ account: "a&b" })}>Account</button>
        <button onClick={() => change({ account: undefined, q: "" })}>
          Clear
        </button>
        <button
          onClick={() =>
            void submit(null, { method: "post", action: "/workers/ben?index" })
          }
        >
          Add Note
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
        action: () => null,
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
    /** Starts to open another page, without waiting for it. */
    open: (to: string) =>
      act(async () => {
        void router.navigate(to);
        await Promise.resolve();
      }),
    slowly: (now = true) => {
      slow = now;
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

  it("keeps what was asked for while a record opens with it", async () => {
    const page = open("/workers/ana?size=5");
    await screen.findByText("Shows ?size=5");
    page.slowly();
    await press("Archived");

    await page.open("/workers/ben?archived&size=5");
    expect(screen.getByText("Shows ?archived&size=5")).toBeInTheDocument();
    await page.load();
    expect(page.address()).toBe("/workers/ben?archived&size=5");
  });

  it("adds a change to the record on its way, which still opens, a step from the one before", async () => {
    const page = open("/workers/ana?size=5");
    await screen.findByText("Shows ?size=5");
    page.slowly();

    await page.open("/workers/ben?size=5");
    await press("Archived");
    expect(screen.getByText("Shows ?size=5&archived")).toBeInTheDocument();
    await press("Account");
    await page.load();
    expect(page.address()).toBe("/workers/ben?size=5&archived&account=a%26b");

    page.slowly(false);
    await page.back();
    expect(page.address()).toBe("/workers/ana?size=5");
  });

  it("takes nothing from another page that opens, or a form being saved", async () => {
    const page = open("/workers/ana?archived");
    await screen.findByText("Shows ?archived");
    page.slowly();

    await page.open("/workers/ben?q=smith");
    expect(screen.getByText("Shows ?archived")).toBeInTheDocument();
    await page.load();

    await press("Add Note");
    expect(screen.getByText("Shows ?q=smith")).toBeInTheDocument();
  });
});
