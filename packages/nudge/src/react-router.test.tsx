import { act, render, screen, waitFor } from "@testing-library/react";
import {
  createMemoryRouter,
  createRoutesStub,
  Outlet,
  RouterProvider,
} from "react-router";
import { expect, it, vi } from "vitest";

import { revalidatingForNudge, useNudges } from "./react-router.tsx";

// An App with no `Realtime` link (an Isolated App on a stage without one, or
// a deployed stage without a domain): its token route answers 404, as
// `nudgeTokenLoader`'s own test shows. The page still renders, and never
// opens a connection.

const connect = vi.hoisted(() => vi.fn());
vi.mock("mqtt", () => ({ connect }));

function Workers() {
  useNudges({ kinds: ["worker"] });
  return <h1>Workers</h1>;
}

it("renders a page with no Realtime to hear, and doesn't connect", async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 404 }));
  vi.stubGlobal("fetch", fetch);
  const Stub = createRoutesStub([{ path: "/", Component: Workers }]);

  render(<Stub />);

  expect(
    await screen.findByRole("heading", { name: "Workers" }),
  ).toBeInTheDocument();
  await waitFor(() =>
    expect(document.documentElement.dataset.nudges).toBe("refused"),
  );
  expect(fetch).toHaveBeenCalledWith("/nudges/token", expect.anything());
  expect(connect).not.toHaveBeenCalled();
});

it("tells a route's shouldRevalidate when a Nudge is why, and only then", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ token: "t", url: "wss://iot.example/mqtt", topic: "home" }),
  );
  const handlers: Record<string, (...args: unknown[]) => void> = {};
  connect.mockReturnValue({
    on: (event: string, handler: () => void) => (handlers[event] = handler),
    subscribe: (_topic: string, _options: object, done: () => void) => done(),
    end: () => {},
  });
  const loaders = { asks: vi.fn(() => null), copies: vi.fn(() => null) };
  const router = createMemoryRouter([
    {
      HydrateFallback: () => null,
      id: "asks",
      loader: loaders.asks,
      shouldRevalidate: () => !revalidatingForNudge(),
      element: <Outlet />,
      children: [{ path: "/", loader: loaders.copies, Component: Workers }],
    },
  ]);
  render(<RouterProvider router={router} />);
  await waitFor(() => expect(handlers.connect).toBeDefined());
  act(() => handlers.connect!());
  const calls = () => [
    loaders.asks.mock.calls.length,
    loaders.copies.mock.calls.length,
  ];
  expect(calls()).toEqual([1, 1]);

  const nudge = new TextEncoder().encode('{"kind":"worker","id":"w1"}');
  act(() => handlers.message!("home", nudge));
  await waitFor(() => expect(calls()).toEqual([1, 2]));

  await act(() => router.revalidate());
  expect(calls()).toEqual([2, 3]);
});
