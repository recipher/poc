// @vitest-environment jsdom

import { act, cleanup, render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useRevalidateOnVisible } from "./react-router";
import * as revalidate from "./revalidate";

let visibility: DocumentVisibilityState = "visible";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visibility,
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A page whose root uses the hook: resolves to how often its loader ran. */
async function renderPage() {
  const loader = vi.fn(() => null);
  function Root() {
    useRevalidateOnVisible();
    return <p>page</p>;
  }
  const router = createMemoryRouter([
    { id: "root", path: "/", loader, Component: Root },
  ]);
  render(<RouterProvider router={router} />);
  await act(async () => {
    await router.navigate("/");
  });
  loader.mockClear();
  return loader;
}

/** The tab is hidden, then shown again after `minutes`. */
async function hideAndShow(minutes: number) {
  await act(async () => {
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(minutes * 60 * 1000);
    visibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

describe("useRevalidateOnVisible", () => {
  it("revalidates the loaders when the page becomes visible again", async () => {
    const loader = await renderPage();

    await hideAndShow(0.1);

    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("doesn't revalidate when the page is hidden", async () => {
    const loader = await renderPage();

    await act(async () => {
      visibility = "hidden";
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(loader).not.toHaveBeenCalled();
  });

  it("revalidates at most about once a minute", async () => {
    const loader = await renderPage();

    await hideAndShow(0.1);
    await hideAndShow(0.5);
    expect(loader).toHaveBeenCalledTimes(1);

    await hideAndShow(0.5);
    expect(loader).toHaveBeenCalledTimes(2);
  });
});

describe("the old revalidate entry", () => {
  it("is the React Router adapter", () => {
    expect(revalidate.useRevalidateOnVisible).toBe(useRevalidateOnVisible);
  });
});
