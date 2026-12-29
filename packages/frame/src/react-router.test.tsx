import { act, render, screen, waitFor } from "@testing-library/react";
import { createRoutesStub, data, Link } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  BridgeFallback,
  ShellLink,
  useRootData,
  useShellLeaveWarning,
  useShellReport,
  useShellTheme,
} from "./react-router";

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
    // React warns of a script it renders on the client: the App renders the
    // fallback only on the server.
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const script = 'if (window.top === window.self) { "the bridge"; }';
    const { container } = renderInRoot(
      <BridgeFallback />,
      "https://shell.example",
      script,
    );

    await waitFor(() =>
      expect(container.querySelector("script")?.textContent).toBe(script),
    );
    expect(error).toHaveBeenCalledWith(
      expect.stringMatching(/^Encountered a script tag/),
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

    // Sent until it's heard: the App can show before its effect listens.
    await waitFor(() => {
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
});

describe("ShellLink", () => {
  it("links to the Shell URL on the root loader's Shell origin", async () => {
    renderInRoot(
      <ShellLink app="worker" to="/">
        Active workers
      </ShellLink>,
      "https://shell.example",
    );

    expect(
      await screen.findByRole("link", { name: "Active workers" }),
    ).toHaveAttribute("href", "https://shell.example/worker");
  });

  it("is disabled without a Shell origin", async () => {
    renderInRoot(
      <ShellLink app="worker" to="/">
        Active workers
      </ShellLink>,
    );

    const link = await screen.findByRole("link", { name: "Active workers" });
    expect(link).not.toHaveAttribute("href");
    expect(link).toHaveAttribute("aria-disabled", "true");
  });
});

describe("useRootData", () => {
  function Root() {
    const root = useRootData<{ user: string }>();
    useShellReport();
    return (
      <>
        <BridgeFallback />
        <p>{root?.user ?? "no root data"}</p>
      </>
    );
  }

  function renderRoot({ refused }: { refused: boolean }) {
    const rootData = {
      user: "Alice",
      shellOrigin: "https://shell.example",
      bridgeFallback: '"the bridge";',
    };
    const Stub = createRoutesStub([
      {
        id: "root",
        path: "/",
        middleware: [
          () => {
            if (refused) {
              throw data(rootData, {
                status: 403,
                statusText: "Not permitted",
              });
            }
          },
        ],
        loader: () => rootData,
        HydrateFallback: () => null,
        Component: Root,
        ErrorBoundary: Root,
        children: [{ index: true, Component: () => null }],
      },
    ]);
    return render(<Stub />);
  }

  it("is the root loader's data", async () => {
    renderRoot({ refused: false });

    expect(await screen.findByText("Alice")).toBeInTheDocument();
  });

  it("is the data a root middleware refused the request with, when no loader ran, for the frame's wiring too", async () => {
    const parent = framed();
    const { container } = renderRoot({ refused: true });

    expect(await screen.findByText("Alice")).toBeInTheDocument();
    expect(container.querySelector("script")?.textContent).toBe(
      '"the bridge";',
    );
    await waitFor(() =>
      expect(parent.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: "poc:location", path: "/" }),
        "https://shell.example",
      ),
    );
  });
});

describe("useShellLeaveWarning", () => {
  it("tells the Shell the root loader names what would be lost", async () => {
    const parent = framed();
    function Unsaved() {
      useShellLeaveWarning(true, "A draft");
      return null;
    }
    renderInRoot(<Unsaved />, "https://shell.example");

    await waitFor(() =>
      expect(parent.postMessage).toHaveBeenCalledWith(
        { type: "poc:leave-warning", active: true, message: "A draft" },
        "https://shell.example",
      ),
    );
  });
});
