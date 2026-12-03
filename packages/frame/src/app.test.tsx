import { render, waitFor } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BridgeFallback, useShellReport } from "./app";

function Report() {
  useShellReport();
  return null;
}

function renderInRoot(element: React.ReactNode, platformOrigin?: string) {
  const Stub = createRoutesStub([
    {
      id: "root",
      path: "/",
      loader: () => ({ platformOrigin }),
      HydrateFallback: () => null,
      Component: () => element,
    },
  ]);
  return render(<Stub />);
}

describe("BridgeFallback", () => {
  it("renders the fallback script with the shell's origin", async () => {
    const { container } = renderInRoot(
      <BridgeFallback slug="worker" />,
      "https://platform.example",
    );

    await waitFor(() =>
      expect(container.querySelector("script")?.textContent).toContain(
        '"platformOrigin":"https://platform.example"',
      ),
    );
  });

  it("renders nothing without a shell", async () => {
    const { container } = renderInRoot(
      <>
        <BridgeFallback slug="worker" />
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
    renderInRoot(<Report />, "https://platform.example");

    await waitFor(() =>
      expect(parent.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: "poc:location", path: "/" }),
        "https://platform.example",
      ),
    );
  });
});
