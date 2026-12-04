import { act, render, screen, waitFor } from "@testing-library/react";
import { createRoutesStub, Link } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as app from "./app";
import { BridgeFallback, useShellReport, useShellTheme } from "./react-router";

function renderInRoot(
  element: React.ReactNode,
  shellOrigin?: string,
  bridgeFallback?: string,
) {
  const Stub = createRoutesStub([
    {
      id: "root",
      path: "/",
      loader: () => ({ shellOrigin, bridgeFallback }),
      HydrateFallback: () => null,
      Component: () => element,
      children: [{ path: "*", Component: () => null }],
    },
  ]);
  return render(<Stub />);
}

/** Pretends the test window sits in a frame, under another window. */
function framed() {
  const other = document.body.appendChild(document.createElement("iframe"));
  const parent = other.contentWindow!;
  vi.spyOn(parent, "postMessage").mockImplementation(() => {});
  vi.spyOn(window, "parent", "get").mockReturnValue(parent);
  return parent as Window & { postMessage: ReturnType<typeof vi.fn> };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("BridgeFallback", () => {
  it("renders the root loader's fallback script as it is", async () => {
    const script = 'if (window.top === window.self) { "the bridge"; }';
    const { container } = renderInRoot(
      <BridgeFallback />,
      "https://shell.example",
      script,
    );

    await waitFor(() =>
      expect(container.querySelector("script")?.textContent).toBe(script),
    );
  });

  it("renders nothing without a shell", async () => {
    const { container } = renderInRoot(
      <>
        <BridgeFallback />
        <p>ready</p>
      </>,
    );

    await waitFor(() => expect(container).toHaveTextContent("ready"));
    expect(container.querySelector("script")).toBeNull();
  });
});

describe("useShellReport", () => {
  function Report() {
    useShellReport();
    return <Link to="/jobs?x=1#top">Jobs</Link>;
  }

  it("reports the router's Location to the Shell at the root loader's origin", async () => {
    const parent = framed();
    renderInRoot(<Report />, "https://shell.example");

    await waitFor(() =>
      expect(parent.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: "poc:location", path: "/" }),
        "https://shell.example",
      ),
    );

    act(() => screen.getByText("Jobs").click());

    await waitFor(() =>
      expect(parent.postMessage).toHaveBeenLastCalledWith(
        expect.objectContaining({
          path: "/jobs",
          search: "?x=1",
          hash: "#top",
        }),
        "https://shell.example",
      ),
    );
  });
});

describe("useShellTheme", () => {
  function Themed({ onTheme }: { onTheme: (theme: unknown) => void }) {
    useShellTheme(onTheme);
    return <p>ready</p>;
  }

  it("takes the Shell's theme from the root loader's origin", async () => {
    const parent = framed();
    const onTheme = vi.fn();
    renderInRoot(<Themed onTheme={onTheme} />, "https://shell.example");
    await screen.findByText("ready");

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "poc:theme", theme: "dark" },
          origin: "https://shell.example",
          source: parent,
        }),
      );
    });

    expect(onTheme).toHaveBeenCalledWith("dark");
  });
});

describe("the old app entry", () => {
  it("exports the React Router adapter's hooks and fallback", () => {
    expect(app).toEqual(
      expect.objectContaining({
        BridgeFallback,
        useShellReport,
        useShellTheme,
      }),
    );
  });
});
