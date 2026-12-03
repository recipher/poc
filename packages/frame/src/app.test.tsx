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
  signOutUrl?: string,
) {
  const Stub = createRoutesStub([
    {
      id: "root",
      path: "/",
      loader: () => ({ shellOrigin, signOutUrl }),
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
      "https://shell.example",
    );

    await waitFor(() =>
      expect(container.querySelector("script")?.textContent).toContain(
        '"shellOrigin":"https://shell.example"',
      ),
    );
  });

  it("tells the bridge where to finish a sign-out", async () => {
    const signOutUrl = "https://auth.example/oidc/logout?client_id=shell";
    const { container } = renderInRoot(
      <BridgeFallback slug="worker" />,
      "https://shell.example",
      signOutUrl,
    );

    await waitFor(() =>
      expect(container.querySelector("script")?.textContent).toContain(
        `"signOutUrl":${JSON.stringify(signOutUrl)}`,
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
    renderInRoot(<Report />, "https://shell.example");

    await waitFor(() =>
      expect(parent.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: "poc:location", path: "/" }),
        "https://shell.example",
      ),
    );
  });
});
