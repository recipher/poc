import { act, render, screen, waitFor } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BridgeFallback, useShellReport, useShellTheme } from "./app";

function Report() {
  useShellReport();
  return null;
}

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
    },
  ]);
  return render(<Stub />);
}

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
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reports the location to the shell from the root loader's origin", async () => {
    const parent = { postMessage: vi.fn() };
    vi.spyOn(window, "parent", "get").mockReturnValue(
      parent as unknown as Window,
    );
    renderInRoot(<Report />, "https://shell.example");

    await waitFor(() =>
      expect(parent.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: "poc:location", path: "/" }),
        "https://shell.example",
      ),
    );
  });
});

describe("useShellTheme", () => {
  const shell = "https://shell.example";

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Pretends the test window sits in a frame, under another window. */
  function framed() {
    const other = document.body.appendChild(document.createElement("iframe"));
    const parent = other.contentWindow!;
    vi.spyOn(window, "parent", "get").mockReturnValue(parent);
    return parent;
  }

  function Themed({ onTheme }: { onTheme: (theme: unknown) => void }) {
    useShellTheme(onTheme);
    return <p>ready</p>;
  }

  async function renderThemed(shellOrigin?: string) {
    const onTheme = vi.fn();
    renderInRoot(<Themed onTheme={onTheme} />, shellOrigin);
    await screen.findByText("ready");
    return onTheme;
  }

  function post(init: MessageEventInit) {
    act(() => {
      window.dispatchEvent(new MessageEvent("message", init));
    });
  }

  it("shows the theme the Shell sends, or the system's for null", async () => {
    const parent = framed();
    const onTheme = await renderThemed(shell);

    post({
      data: { type: "poc:theme", theme: "dark" },
      origin: shell,
      source: parent,
    });
    post({
      data: { type: "poc:theme", theme: null },
      origin: shell,
      source: parent,
    });

    expect(onTheme.mock.calls).toEqual([["dark"], [null]]);
  });

  it("ignores other origins, other windows and other messages", async () => {
    const parent = framed();
    const onTheme = await renderThemed(shell);

    const theme = { type: "poc:theme", theme: "dark" };
    post({ data: theme, origin: "https://evil.example", source: parent });
    post({ data: theme, origin: shell, source: window });
    post({
      data: { type: "poc:report-location" },
      origin: shell,
      source: parent,
    });
    post({
      data: { type: "poc:theme", theme: "blue" },
      origin: shell,
      source: parent,
    });

    expect(onTheme).not.toHaveBeenCalled();
  });

  it("does nothing without a Shell origin", async () => {
    const parent = framed();
    const onTheme = await renderThemed();

    post({
      data: { type: "poc:theme", theme: "dark" },
      origin: shell,
      source: parent,
    });
    post({
      data: { type: "poc:theme", theme: "dark" },
      origin: "",
      source: parent,
    });

    expect(onTheme).not.toHaveBeenCalled();
  });
});
