import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useShellReport } from "./app";
import { ShellLink } from "./link";

const shell = "https://shell.example";
const home = { pathname: "/", search: "", hash: "" };

/** An App's root: it reports to the Shell, and links to another App. */
function Root({
  origin,
  onOpen,
}: {
  origin: string | undefined;
  onOpen?: () => unknown;
}) {
  useShellReport(origin, home);
  return (
    <ShellLink
      shellOrigin={origin}
      onOpen={onOpen}
      app="account"
      to="/accounts/7?tab=notes#top"
      className="card"
    >
      Open accounts
    </ShellLink>
  );
}

/**
 * Pretends the test window sits in a frame: its parent is another window,
 * whose postMessage is a spy.
 */
function framed() {
  const other = document.body.appendChild(document.createElement("iframe"));
  const parent = other.contentWindow!;
  vi.spyOn(parent, "postMessage").mockImplementation(() => {});
  vi.spyOn(window, "parent", "get").mockReturnValue(parent);
  return parent as Window & { postMessage: ReturnType<typeof vi.fn> };
}

/** The Shell's report request, from `source`, with or without the flag. */
function askFrom(source: Window, flags: { navigate?: true } = {}) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: shell,
        source,
        data: { type: "poc:report-location", ...flags },
      }),
    );
  });
}

/** Renders the root framed by a Shell that hasn't yet flagged support. */
function renderFramed(onOpen?: () => unknown) {
  const parent = framed();
  render(<Root origin={shell} onOpen={onOpen} />);
  // Forgets any earlier test's flag, as a Shell from before the flag would.
  askFrom(parent);
  parent.postMessage.mockClear();
  return parent;
}

function link() {
  return screen.getByRole("link", { name: "Open accounts" });
}

const navigationRequest = {
  type: "poc:navigate",
  slug: "account",
  path: "/accounts/7",
  search: "?tab=notes",
  hash: "#top",
};

// Whether each click reached the document still able to follow its `href`.
// The listener cancels it after, as jsdom can't navigate.
let followed: boolean[];
function recordFollowed(event: MouseEvent) {
  followed.push(!event.defaultPrevented);
  event.preventDefault();
}

beforeEach(() => {
  followed = [];
  document.addEventListener("click", recordFollowed);
});

afterEach(() => {
  document.removeEventListener("click", recordFollowed);
  vi.restoreAllMocks();
});

describe("ShellLink", () => {
  it("links to the target's Shell URL, in the top window", () => {
    render(<Root origin={shell} />);

    expect(link()).toHaveAttribute(
      "href",
      "https://shell.example/account/accounts/7?tab=notes#top",
    );
    expect(link()).toHaveAttribute("target", "_top");
    expect(link()).toHaveClass("card");
  });

  it("sends a plain click to the Shell as a Navigation request once the Shell flags support", () => {
    const parent = renderFramed();
    askFrom(parent, { navigate: true });
    parent.postMessage.mockClear();
    fireEvent.click(link());

    expect(followed).toEqual([false]);
    expect(parent.postMessage).toHaveBeenCalledOnce();
    expect(parent.postMessage).toHaveBeenCalledWith(navigationRequest, shell);
  });

  it.each([
    ["Cmd", { metaKey: true }],
    ["Ctrl", { ctrlKey: true }],
    ["Shift", { shiftKey: true }],
    ["Alt", { altKey: true }],
    ["middle button", { button: 1 }],
  ])("follows the href on a %s click", (_, init) => {
    const parent = renderFramed();
    askFrom(parent, { navigate: true });
    parent.postMessage.mockClear();
    fireEvent.click(link(), init);

    expect(followed).toEqual([true]);
    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  it("leaves a click something else has already handled", () => {
    const parent = renderFramed();
    askFrom(parent, { navigate: true });
    parent.postMessage.mockClear();
    const handled = (event: MouseEvent) => event.preventDefault();
    link().addEventListener("click", handled);
    fireEvent.click(link());

    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  it("follows the href before the Shell flags support", () => {
    const parent = renderFramed();
    fireEvent.click(link());

    expect(followed).toEqual([true]);
    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  it("follows the href once a Shell asks again without the flag", () => {
    const parent = renderFramed();
    askFrom(parent, { navigate: true });
    askFrom(parent);
    parent.postMessage.mockClear();
    fireEvent.click(link());

    expect(followed).toEqual([true]);
    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  it("ignores a flag from anywhere but the Shell in its parent", () => {
    const parent = renderFramed();
    askFrom(window, { navigate: true });
    fireEvent.click(link());

    expect(followed).toEqual([true]);
    expect(parent.postMessage).not.toHaveBeenCalledWith(
      navigationRequest,
      shell,
    );
  });

  it("follows the href at the top level", () => {
    // Flags support while framed, then the page is the top window.
    const parent = renderFramed();
    askFrom(parent, { navigate: true });
    vi.restoreAllMocks();
    fireEvent.click(link());

    expect(followed).toEqual([true]);
  });

  it("is a disabled link without a Shell, as in Isolation", () => {
    render(<Root origin={undefined} />);

    expect(link()).not.toHaveAttribute("href");
    expect(link()).toHaveAttribute("aria-disabled", "true");
    expect(link()).toHaveTextContent("Open accounts");
    expect(link()).toHaveClass("card");
  });

  describe("with something to do first", () => {
    it("does it on a plain click, and sends the Navigation request once it's done", async () => {
      let done!: () => void;
      const onOpen = vi.fn(
        () => new Promise<void>((resolve) => (done = resolve)),
      );
      const parent = renderFramed(onOpen);
      askFrom(parent, { navigate: true });
      parent.postMessage.mockClear();
      fireEvent.click(link());

      expect(followed).toEqual([false]);
      expect(onOpen).toHaveBeenCalledOnce();
      expect(parent.postMessage).not.toHaveBeenCalled();

      await act(async () => done());

      expect(parent.postMessage).toHaveBeenCalledWith(navigationRequest, shell);
    });

    it("sends the Navigation request after a second if it hasn't finished", async () => {
      vi.useFakeTimers();
      try {
        const parent = renderFramed(() => new Promise(() => {}));
        askFrom(parent, { navigate: true });
        parent.postMessage.mockClear();
        fireEvent.click(link());

        await act(() => vi.advanceTimersByTimeAsync(999));
        expect(parent.postMessage).not.toHaveBeenCalled();

        await act(() => vi.advanceTimersByTimeAsync(1));
        expect(parent.postMessage).toHaveBeenCalledWith(
          navigationRequest,
          shell,
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it("sends the Navigation request even if it fails", async () => {
      const parent = renderFramed(() => Promise.reject(new Error("offline")));
      askFrom(parent, { navigate: true });
      parent.postMessage.mockClear();
      fireEvent.click(link());

      await waitFor(() =>
        expect(parent.postMessage).toHaveBeenCalledWith(
          navigationRequest,
          shell,
        ),
      );
    });

    it("does it on a modified click too, and follows the href without waiting", () => {
      const onOpen = vi.fn(() => new Promise(() => {}));
      const parent = renderFramed(onOpen);
      askFrom(parent, { navigate: true });
      parent.postMessage.mockClear();
      fireEvent.click(link(), { metaKey: true });

      expect(onOpen).toHaveBeenCalledOnce();
      expect(followed).toEqual([true]);
      expect(parent.postMessage).not.toHaveBeenCalled();
    });

    it("does it on a plain click that follows the href, before the Shell flags support", () => {
      const onOpen = vi.fn();
      renderFramed(onOpen);
      fireEvent.click(link());

      expect(onOpen).toHaveBeenCalledOnce();
      expect(followed).toEqual([true]);
    });

    it("does it on a middle click, which opens a new tab", () => {
      const onOpen = vi.fn();
      renderFramed(onOpen);
      fireEvent(
        link(),
        new MouseEvent("auxclick", { bubbles: true, button: 1 }),
      );

      expect(onOpen).toHaveBeenCalledOnce();
    });

    it("leaves it undone on a click something else has already handled", () => {
      const onOpen = vi.fn();
      renderFramed(onOpen);
      link().addEventListener("click", (event) => event.preventDefault());
      fireEvent.click(link());

      expect(onOpen).not.toHaveBeenCalled();
    });

    it("can't be done on a disabled link", () => {
      const onOpen = vi.fn();
      render(<Root origin={undefined} onOpen={onOpen} />);
      fireEvent.click(link());

      expect(onOpen).not.toHaveBeenCalled();
    });
  });
});
