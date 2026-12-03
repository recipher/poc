import { act, render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useReportLocation } from "./report";

const shell = "https://platform.example";

function Reporter({ origin }: { origin: string | undefined }) {
  useReportLocation(origin);
  return null;
}

function renderAt(
  path: string,
  { origin }: { origin?: string } = { origin: shell },
) {
  const router = createMemoryRouter(
    [{ path: "*", element: <Reporter origin={origin} /> }],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

/** Pretends the test window sits in a frame whose parent is a spy. */
function frameWindow() {
  const parent = { postMessage: vi.fn() };
  vi.spyOn(window, "parent", "get").mockReturnValue(
    parent as unknown as Window,
  );
  return parent;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useReportLocation", () => {
  it("reports the first location and every navigation to the shell", async () => {
    const parent = frameWindow();
    document.title = "Worker";
    const router = renderAt("/jobs?x=1#top");

    expect(parent.postMessage).toHaveBeenLastCalledWith(
      {
        type: "poc:location",
        path: "/jobs",
        search: "?x=1",
        hash: "#top",
        title: "Worker",
      },
      shell,
    );

    await act(() => router.navigate("/jobs/42"));

    expect(parent.postMessage).toHaveBeenCalledTimes(2);
    expect(parent.postMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: "/jobs/42", search: "", hash: "" }),
      shell,
    );
  });

  it("stays quiet at the top level", () => {
    const post = vi.spyOn(window, "postMessage");
    renderAt("/");

    expect(post).not.toHaveBeenCalled();
  });

  it("stays quiet without a shell origin", () => {
    const parent = frameWindow();
    renderAt("/", {});

    expect(parent.postMessage).not.toHaveBeenCalled();
  });
});
