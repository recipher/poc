import { render, screen, waitFor } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import { useNudges } from "./react-router.tsx";

// An App with no `Realtime` link (an Isolated App on a stage without one, or
// a deployed stage without a domain): its token route answers 404, as
// `nudgeTokenLoader`'s own test shows. The page still renders, and never
// opens a connection.

const connect = vi.hoisted(() => vi.fn());
vi.mock("mqtt", () => ({ connect }));

afterEach(() => {
  vi.unstubAllGlobals();
});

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
