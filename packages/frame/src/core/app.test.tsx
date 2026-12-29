import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  type Location,
  useShellLeaveWarning,
  useShellReport,
  useShellTheme,
} from "./app";

const shell = "https://shell.example";

function Reporter(props: { origin: string | undefined; location: Location }) {
  useShellReport(props.origin, props.location);
  return null;
}

function at(href: string, key?: string): Location {
  const url = new URL(href, "https://worker.example");
  return { pathname: url.pathname, search: url.search, hash: url.hash, key };
}

function renderAt(
  path: string,
  { origin }: { origin?: string } = { origin: shell },
) {
  const { rerender } = render(<Reporter origin={origin} location={at(path)} />);
  return {
    navigate: (location: Location) =>
      rerender(<Reporter origin={origin} location={location} />),
  };
}

function frameWindow() {
  const other = document.body.appendChild(document.createElement("iframe"));
  const parent = other.contentWindow!;
  vi.spyOn(parent, "postMessage").mockImplementation(() => {});
  vi.spyOn(window, "parent", "get").mockReturnValue(parent);
  return parent as Window & { postMessage: ReturnType<typeof vi.fn> };
}

function post(init: MessageEventInit) {
  act(() => {
    window.dispatchEvent(new MessageEvent("message", init));
  });
}

function askFrom(origin: string, source: Window) {
  post({ origin, source, data: { type: "poc:report-location" } });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useShellReport", () => {
  it("reports the first Location and every navigation to the Shell", () => {
    const parent = frameWindow();
    document.title = "Worker";
    const { navigate } = renderAt("/jobs?x=1#top");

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

    navigate(at("/jobs/42"));

    expect(parent.postMessage).toHaveBeenCalledTimes(2);
    expect(parent.postMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: "/jobs/42", search: "", hash: "" }),
      shell,
    );
  });

  it("reports once per Location, not once per render", () => {
    const parent = frameWindow();
    const { navigate } = renderAt("/jobs");

    navigate(at("/jobs"));

    expect(parent.postMessage).toHaveBeenCalledTimes(1);
  });

  it("reports a navigation to the same URL when the router gives it a new key", () => {
    const parent = frameWindow();
    const { navigate } = renderAt("/jobs");

    navigate(at("/jobs", "a"));
    navigate(at("/jobs", "b"));

    expect(parent.postMessage).toHaveBeenCalledTimes(3);
  });

  it("reports again when the Shell asks", () => {
    const parent = frameWindow();
    renderAt("/jobs");
    askFrom(shell, parent);

    expect(parent.postMessage).toHaveBeenCalledTimes(2);
    expect(parent.postMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: "/jobs" }),
      shell,
    );
  });

  it("ignores requests from anyone but the Shell", () => {
    const parent = frameWindow();
    renderAt("/jobs");
    askFrom("https://evil.example", parent);
    askFrom(shell, window);

    expect(parent.postMessage).toHaveBeenCalledTimes(1);
  });

  it("stays quiet at the top level", () => {
    const send = vi.spyOn(window, "postMessage");
    renderAt("/");

    expect(send).not.toHaveBeenCalled();
  });

  it("stays quiet without a Shell origin", () => {
    const parent = frameWindow();
    renderAt("/", {});

    expect(parent.postMessage).not.toHaveBeenCalled();
  });
});

describe("useShellTheme", () => {
  function Themed(props: {
    origin: string | undefined;
    onTheme: (theme: unknown) => void;
  }) {
    useShellTheme(props.origin, props.onTheme);
    return null;
  }

  function renderThemed(origin?: string) {
    const onTheme = vi.fn();
    render(<Themed origin={origin} onTheme={onTheme} />);
    return onTheme;
  }

  it("shows the theme the Shell sends, or the system's for null", () => {
    const parent = frameWindow();
    const onTheme = renderThemed(shell);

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

  it("ignores other origins, other windows and other messages", () => {
    const parent = frameWindow();
    const onTheme = renderThemed(shell);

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

  it("does nothing without a Shell origin", () => {
    const parent = frameWindow();
    const onTheme = renderThemed();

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

describe("useShellLeaveWarning", () => {
  interface Props {
    active: boolean;
    message?: string;
    origin?: string | undefined;
  }

  function Unsaved({ active, message, origin }: Props) {
    useShellLeaveWarning(origin, active, message);
    return null;
  }

  function renderUnsaved(props: Props) {
    const { rerender, unmount } = render(<Unsaved origin={shell} {...props} />);
    return {
      now: (next: Props) => rerender(<Unsaved origin={shell} {...next} />),
      unmount,
    };
  }

  const warning = (message?: string) => ({
    type: "poc:leave-warning",
    active: true,
    ...(message !== undefined && { message }),
  });
  const clear = { type: "poc:leave-warning", active: false };

  it("tells the Shell once there's something to lose, and once there isn't", () => {
    const parent = frameWindow();
    const { now } = renderUnsaved({ active: false });
    expect(parent.postMessage).not.toHaveBeenCalled();

    now({ active: true });
    expect(parent.postMessage).toHaveBeenLastCalledWith(warning(), shell);

    now({ active: false });
    expect(parent.postMessage).toHaveBeenLastCalledWith(clear, shell);
  });

  it("tells the Shell what would be lost, again when that changes", () => {
    const parent = frameWindow();
    const { now } = renderUnsaved({ active: true, message: "One file" });
    expect(parent.postMessage).toHaveBeenLastCalledWith(
      warning("One file"),
      shell,
    );

    now({ active: true, message: "Two files" });
    expect(parent.postMessage).toHaveBeenLastCalledWith(
      warning("Two files"),
      shell,
    );
  });

  it("clears it as it unmounts", () => {
    const parent = frameWindow();
    renderUnsaved({ active: true }).unmount();

    expect(parent.postMessage).toHaveBeenLastCalledWith(clear, shell);
  });

  it("clears it as the App's page goes, and says it again if the page comes back", () => {
    const parent = frameWindow();
    renderUnsaved({ active: true });

    window.dispatchEvent(new Event("pagehide"));
    expect(parent.postMessage).toHaveBeenLastCalledWith(clear, shell);

    window.dispatchEvent(new Event("pageshow"));
    expect(parent.postMessage).toHaveBeenLastCalledWith(warning(), shell);
  });

  it("says it again when the Shell asks for a report, as it may not have been listening", () => {
    const parent = frameWindow();
    renderUnsaved({ active: true });
    parent.postMessage.mockClear();
    askFrom(shell, parent);

    expect(parent.postMessage).toHaveBeenCalledExactlyOnceWith(
      warning(),
      shell,
    );
  });

  it("stays quiet when asked with nothing to lose", () => {
    const parent = frameWindow();
    renderUnsaved({ active: false });
    askFrom(shell, parent);

    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  it("stays quiet in Isolation and at the top level", () => {
    const send = vi.spyOn(window, "postMessage");
    renderUnsaved({ active: true });
    const parent = frameWindow();
    renderUnsaved({ active: true, origin: undefined });

    expect(send).not.toHaveBeenCalled();
    expect(parent.postMessage).not.toHaveBeenCalled();
  });
});
