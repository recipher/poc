import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ShellLink, useShellReport, useShellTheme } from "./next";

/** Where Next's router is: its path and query, but never the fragment. */
const router = vi.hoisted(() => ({ pathname: "/", search: "" }));

vi.mock("next/navigation", () => ({
  usePathname: () => router.pathname,
  useSearchParams: () => new URLSearchParams(router.search),
}));

const shell = "https://shell.example";

/** Pretends the test window sits in a frame, under another window. */
function framed() {
  const other = document.body.appendChild(document.createElement("iframe"));
  const parent = other.contentWindow!;
  vi.spyOn(parent, "postMessage").mockImplementation(() => {});
  vi.spyOn(window, "parent", "get").mockReturnValue(parent);
  return parent as Window & { postMessage: ReturnType<typeof vi.fn> };
}

/** Moves the browser and Next's router to `url`, as a client navigation does. */
function navigate(url: string) {
  const { pathname, search } = new URL(url, window.location.href);
  window.history.pushState(null, "", url);
  router.pathname = pathname;
  router.search = search;
}

function Report() {
  useShellReport(shell);
  return <p>ready</p>;
}

beforeEach(() => {
  navigate("/");
  document.title = "Access";
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useShellReport", () => {
  it("reports where the browser is, fragment included", () => {
    const parent = framed();
    navigate("/users?q=a#top");

    render(<Report />);

    expect(parent.postMessage).toHaveBeenLastCalledWith(
      {
        type: "poc:location",
        path: "/users",
        search: "?q=a",
        hash: "#top",
        title: "Access",
      },
      shell,
    );
  });

  it("reports again after each navigation of Next's router", () => {
    const parent = framed();
    const { rerender } = render(<Report />);

    navigate("/users/1#notes");
    rerender(<Report />);

    expect(parent.postMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: "/users/1", hash: "#notes" }),
      shell,
    );
  });

  it("reports again when only the fragment changes", () => {
    const parent = framed();
    render(<Report />);

    act(() => {
      window.location.hash = "#later";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });

    expect(parent.postMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: "/", hash: "#later" }),
      shell,
    );
  });

  it("reports again when a page sets its title after rendering, as on its data's arrival", async () => {
    const parent = framed();
    render(<Report />);

    await act(async () => {
      document.title = "Bob Okafor";
      // The observer that notices calls back in a microtask.
      await Promise.resolve();
    });

    expect(parent.postMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: "/", title: "Bob Okafor" }),
      shell,
    );
  });

  it("doesn't report for a change in the head that leaves the title alone", async () => {
    const parent = framed();
    render(<Report />);
    parent.postMessage.mockClear();

    await act(async () => {
      document.head.appendChild(document.createElement("meta"));
      await Promise.resolve();
    });

    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  it("reports when the Shell asks", () => {
    const parent = framed();
    render(<Report />);
    parent.postMessage.mockClear();

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "poc:report-location" },
          origin: shell,
          source: parent,
        }),
      );
    });

    expect(parent.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "poc:location", path: "/" }),
      shell,
    );
  });

  it("says nothing without a Shell", () => {
    const parent = framed();
    function Alone() {
      useShellReport(undefined);
      return null;
    }

    render(<Alone />);

    expect(parent.postMessage).not.toHaveBeenCalled();
  });
});

describe("useShellTheme", () => {
  it("takes the Shell's theme from its origin", async () => {
    const parent = framed();
    const onTheme = vi.fn();
    function Themed() {
      useShellTheme(shell, onTheme);
      return <p>ready</p>;
    }
    render(<Themed />);
    await screen.findByText("ready");

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "poc:theme", theme: "dark" },
          origin: shell,
          source: parent,
        }),
      );
    });

    expect(onTheme).toHaveBeenCalledWith("dark");
  });
});

describe("ShellLink", () => {
  it("links to the Shell URL on the Shell origin it's given", () => {
    render(
      <ShellLink shellOrigin={shell} app="worker" to="/workers/7">
        Ada
      </ShellLink>,
    );

    const link = screen.getByRole("link", { name: "Ada" });
    expect(link).toHaveAttribute(
      "href",
      "https://shell.example/worker/workers/7",
    );
    expect(link).toHaveAttribute("target", "_top");
  });

  it("sends a plain click to the Shell as a Navigation request once the Shell flags support", () => {
    const parent = framed();
    render(
      <>
        <Report />
        <ShellLink shellOrigin={shell} app="worker" to="/workers/7">
          Ada
        </ShellLink>
      </>,
    );
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "poc:report-location", navigate: true },
          origin: shell,
          source: parent,
        }),
      );
    });
    parent.postMessage.mockClear();

    fireEvent.click(screen.getByRole("link", { name: "Ada" }));

    expect(parent.postMessage).toHaveBeenCalledWith(
      {
        type: "poc:navigate",
        slug: "worker",
        path: "/workers/7",
        search: "",
        hash: "",
      },
      shell,
    );
  });

  it("is disabled without a Shell origin", () => {
    render(
      <ShellLink shellOrigin={undefined} app="worker" to="/">
        Ada
      </ShellLink>,
    );

    const link = screen.getByRole("link", { name: "Ada" });
    expect(link).not.toHaveAttribute("href");
    expect(link).toHaveAttribute("aria-disabled", "true");
  });
});

describe("on the server", () => {
  it("renders with no fragment or title, as the browser's first render does", () => {
    expect(renderToString(<Report />)).toBe("<p>ready</p>");
  });
});
