import { render, waitFor } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BridgeFallback, useShellReport } from "./app";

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
