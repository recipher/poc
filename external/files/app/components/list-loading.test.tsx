import { act, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ListLoading } from "./list-loading";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

async function goTo(next: string) {
  const page = (
    <ListLoading label="Misdeliveries" params={["page"]}>
      <p>An old row</p>
    </ListLoading>
  );
  const router = createMemoryRouter(
    [
      {
        path: "*",
        element: page,
        HydrateFallback: () => null,
        // Answers the first page, and never the next.
        loader: ({ request }) =>
          new URL(request.url).search || request.url.includes("elsewhere")
            ? new Promise(() => {})
            : null,
      },
    ],
    { initialEntries: ["/misdeliveries"] },
  );
  render(<RouterProvider router={router} />);
  await act(() => vi.advanceTimersByTimeAsync(50));
  await act(async () => {
    void router.navigate(next);
    await vi.advanceTimersByTimeAsync(50);
  });
  await act(() => vi.advanceTimersByTimeAsync(300));
  return screen.getByText("An old row").closest("[data-dimmed]");
}

it("dims the rows while others load in their place", async () => {
  expect(await goTo("/misdeliveries?page=2")).not.toBeNull();
});

it.each(["/misdeliveries?id=one", "/elsewhere?page=2"])(
  "dims nothing on the way to %s",
  async (next) => {
    expect(await goTo(next)).toBeNull();
  },
);
