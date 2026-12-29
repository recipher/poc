import { act, render } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { describe, expect, it, vi } from "vitest";

import {
  leaveWarningMessage,
  locationMessage,
  navigateMessage,
  signInRequired,
  signOutRequired,
} from "./message";
import {
  type FrameTheme,
  useFrameLeaveWarning,
  useFrameLocation,
  useFrameReady,
  useFrameTheme,
  useNavigateRequest,
  useSignInRequired,
  useSignOutRequired,
} from "./receive";

const app = "https://worker.example";
const message = locationMessage(
  { pathname: "/jobs/42", search: "", hash: "" },
  "Job 42",
);

function Shell({ onLocation }: { onLocation: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useFrameLocation(frame, app, onLocation);
  return <iframe ref={frame} title="app" />;
}

function renderShell() {
  const onLocation = vi.fn();
  const { getByTitle } = render(<Shell onLocation={onLocation} />);
  const frame = getByTitle("app") as HTMLIFrameElement;
  return { onLocation, frameWindow: frame.contentWindow };
}

function post(init: MessageEventInit) {
  act(() => {
    window.dispatchEvent(new MessageEvent("message", init));
  });
}

describe("useFrameLocation", () => {
  it("passes on location messages from the framed app", () => {
    const { onLocation, frameWindow } = renderShell();
    post({ data: message, origin: app, source: frameWindow });

    expect(onLocation).toHaveBeenCalledWith(message);
  });

  it("asks the app to report once it's listening", () => {
    const post = vi.fn();
    vi.spyOn(
      HTMLIFrameElement.prototype,
      "contentWindow",
      "get",
    ).mockReturnValue({ postMessage: post } as unknown as Window);
    try {
      renderShell();
      expect(post).toHaveBeenCalledWith(
        { type: "poc:report-location", navigate: true },
        app,
      );
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("asks once more on a frame's first Location report, so an App loaded since hears that the Shell carries out Navigation requests", () => {
    const { frameWindow } = renderShell();
    const sent = vi
      .spyOn(frameWindow!, "postMessage")
      .mockImplementation(() => {});
    post({ data: message, origin: app, source: frameWindow });
    post({ data: message, origin: app, source: frameWindow });

    expect(sent).toHaveBeenCalledOnce();
    expect(sent).toHaveBeenCalledWith(
      { type: "poc:report-location", navigate: true },
      app,
    );
  });

  it("doesn't ask a frame still on its first blank page, which has the Shell's origin and would log a mismatch", () => {
    // The frame's real (blank, same-origin) window, with its posts recorded.
    const contentWindow = Object.getOwnPropertyDescriptor(
      HTMLIFrameElement.prototype,
      "contentWindow",
    )!.get!;
    const post = vi.fn();
    vi.spyOn(
      HTMLIFrameElement.prototype,
      "contentWindow",
      "get",
    ).mockImplementation(function (this: HTMLIFrameElement) {
      const frameWindow = contentWindow.call(this) as Window | null;
      if (frameWindow) frameWindow.postMessage = post;
      return frameWindow;
    });
    try {
      const { frameWindow } = renderShell();
      expect(frameWindow?.location.href).toBe("about:blank");
      expect(post).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("ignores other origins, other windows and other messages", () => {
    const { onLocation, frameWindow } = renderShell();
    post({
      data: message,
      origin: "https://evil.example",
      source: frameWindow,
    });
    post({ data: message, origin: app, source: window });
    post({ data: { type: "other" }, origin: app, source: frameWindow });

    expect(onLocation).not.toHaveBeenCalled();
  });
});

function SignInShell({ onSignIn }: { onSignIn: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useSignInRequired(frame, app, onSignIn);
  return <iframe ref={frame} title="app" />;
}

function renderSignInShell() {
  const onSignIn = vi.fn();
  const { getByTitle } = render(<SignInShell onSignIn={onSignIn} />);
  const frame = getByTitle("app") as HTMLIFrameElement;
  return { onSignIn, frameWindow: frame.contentWindow };
}

describe("useSignInRequired", () => {
  const request = signInRequired("app", `${app}/jobs/42?x=1`);

  it("passes on the framed app's request to sign in", () => {
    const { onSignIn, frameWindow } = renderSignInShell();
    post({ data: request, origin: app, source: frameWindow });

    expect(onSignIn).toHaveBeenCalledWith(request);
  });

  it("passes on a frame's request only once, though the page asks again when the Shell asks it to report", () => {
    const { onSignIn, frameWindow } = renderSignInShell();
    post({ data: request, origin: app, source: frameWindow });
    post({ data: request, origin: app, source: frameWindow });

    expect(onSignIn).toHaveBeenCalledOnce();
  });

  it("ignores other origins, other windows, other messages, and a claim to be the shell", () => {
    const { onSignIn, frameWindow } = renderSignInShell();
    post({
      data: request,
      origin: "https://evil.example",
      source: frameWindow,
    });
    post({ data: request, origin: app, source: window });
    post({ data: message, origin: app, source: frameWindow });
    post({
      data: { ...request, client: "shell" },
      origin: app,
      source: frameWindow,
    });

    expect(onSignIn).not.toHaveBeenCalled();
  });
});

function SignOutShell({ onSignOut }: { onSignOut: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useSignOutRequired(frame, app, onSignOut);
  return <iframe ref={frame} title="app" />;
}

function renderSignOutShell() {
  const onSignOut = vi.fn();
  const { getByTitle } = render(<SignOutShell onSignOut={onSignOut} />);
  const frame = getByTitle("app") as HTMLIFrameElement;
  return { onSignOut, frameWindow: frame.contentWindow };
}

describe("useSignOutRequired", () => {
  it("passes on the framed app's request to finish signing out", () => {
    const { onSignOut, frameWindow } = renderSignOutShell();
    post({ data: signOutRequired, origin: app, source: frameWindow });

    expect(onSignOut).toHaveBeenCalledWith(signOutRequired);
  });

  it("passes on a frame's request only once, though the page asks again when the Shell asks it to report", () => {
    const { onSignOut, frameWindow } = renderSignOutShell();
    post({ data: signOutRequired, origin: app, source: frameWindow });
    post({ data: signOutRequired, origin: app, source: frameWindow });

    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it("ignores other origins, other windows and other messages", () => {
    const { onSignOut, frameWindow } = renderSignOutShell();
    post({
      data: signOutRequired,
      origin: "https://evil.example",
      source: frameWindow,
    });
    post({ data: signOutRequired, origin: app, source: window });
    post({ data: message, origin: app, source: frameWindow });

    expect(onSignOut).not.toHaveBeenCalled();
  });
});

function NavigateShell({ onNavigate }: { onNavigate: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useNavigateRequest(frame, app, onNavigate);
  return <iframe ref={frame} title="app" />;
}

describe("useNavigateRequest", () => {
  const request = navigateMessage("account", "/accounts/7?x=1#top");

  function renderNavigateShell() {
    const onNavigate = vi.fn();
    const { getByTitle } = render(<NavigateShell onNavigate={onNavigate} />);
    const frame = getByTitle("app") as HTMLIFrameElement;
    return { onNavigate, frameWindow: frame.contentWindow };
  }

  it("passes on the framed App's Navigation request", () => {
    const { onNavigate, frameWindow } = renderNavigateShell();
    post({ data: request, origin: app, source: frameWindow });

    expect(onNavigate).toHaveBeenCalledWith(request);
  });

  it("ignores other origins, other windows, and a path off the Shell's origin", () => {
    const { onNavigate, frameWindow } = renderNavigateShell();
    post({
      data: request,
      origin: "https://evil.example",
      source: frameWindow,
    });
    post({ data: request, origin: app, source: window });
    post({
      data: { ...request, path: "//evil.example/x" },
      origin: app,
      source: frameWindow,
    });

    expect(onNavigate).not.toHaveBeenCalled();
  });
});

function ReadyShell({ onReady }: { onReady: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useFrameReady(frame, app, onReady);
  return <iframe ref={frame} title="app" />;
}

function renderReadyShell() {
  const onReady = vi.fn();
  const { getByTitle } = render(<ReadyShell onReady={onReady} />);
  const frame = getByTitle("app") as HTMLIFrameElement;
  return { onReady, frameWindow: frame.contentWindow };
}

describe("useFrameReady", () => {
  it.each([
    ["a Location report", message],
    ["a request to sign in", signInRequired("app", `${app}/jobs/42`)],
    ["a request to finish signing out", signOutRequired],
    ["a message of a type added later", { type: "poc:something-new" }],
  ])("fires for %s from the framed App", (_, data) => {
    const { onReady, frameWindow } = renderReadyShell();
    post({ data, origin: app, source: frameWindow });

    expect(onReady).toHaveBeenCalledOnce();
  });

  it("fires only for the first message", () => {
    const { onReady, frameWindow } = renderReadyShell();
    post({ data: message, origin: app, source: frameWindow });
    post({ data: signOutRequired, origin: app, source: frameWindow });

    expect(onReady).toHaveBeenCalledOnce();
  });

  it("ignores other origins and other windows", () => {
    const { onReady, frameWindow } = renderReadyShell();
    post({
      data: message,
      origin: "https://evil.example",
      source: frameWindow,
    });
    post({ data: message, origin: app, source: window });

    expect(onReady).not.toHaveBeenCalled();
  });
});

function ThemeShell({ theme }: { theme: FrameTheme }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useFrameTheme(frame, app, theme);
  return <iframe ref={frame} title="app" />;
}

function renderThemeShell(theme: FrameTheme) {
  const { getByTitle, rerender } = render(<ThemeShell theme={theme} />);
  const frameWindow = (getByTitle("app") as HTMLIFrameElement).contentWindow!;
  const sent = vi
    .spyOn(frameWindow, "postMessage")
    .mockImplementation(() => {});
  return {
    frameWindow,
    sent,
    rethemed: (theme: FrameTheme) => rerender(<ThemeShell theme={theme} />),
  };
}

describe("useFrameTheme", () => {
  it("tells the App nothing before its first message", () => {
    const post = vi.fn();
    vi.spyOn(
      HTMLIFrameElement.prototype,
      "contentWindow",
      "get",
    ).mockReturnValue({ postMessage: post } as unknown as Window);
    try {
      const { rerender } = render(
        <ThemeShell theme={{ shown: "light", chosen: undefined }} />,
      );
      rerender(<ThemeShell theme={{ shown: "dark", chosen: "dark" }} />);

      expect(post).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("tells the App frame the chosen theme when it first speaks", () => {
    const { frameWindow, sent } = renderThemeShell({
      shown: "dark",
      chosen: "dark",
    });
    post({ data: message, origin: app, source: frameWindow });

    expect(sent).toHaveBeenCalledOnce();
    expect(sent).toHaveBeenCalledWith(
      { type: "poc:theme", theme: "dark" },
      app,
    );
  });

  it("tells it to follow the system when nothing is chosen", () => {
    const { frameWindow, sent } = renderThemeShell({
      shown: "dark",
      chosen: undefined,
    });
    post({ data: message, origin: app, source: frameWindow });

    expect(sent).toHaveBeenCalledWith({ type: "poc:theme", theme: null }, app);
  });

  it("tells it again when the chosen theme changes", () => {
    const { frameWindow, sent, rethemed } = renderThemeShell({
      shown: "light",
      chosen: undefined,
    });
    post({ data: message, origin: app, source: frameWindow });
    sent.mockClear();
    rethemed({ shown: "dark", chosen: "dark" });
    rethemed({ shown: "light", chosen: "light" });

    expect(sent).toHaveBeenCalledTimes(2);
    expect(sent).toHaveBeenNthCalledWith(
      1,
      { type: "poc:theme", theme: "dark" },
      app,
    );
    expect(sent).toHaveBeenNthCalledWith(
      2,
      { type: "poc:theme", theme: "light" },
      app,
    );
  });

  it("tells it again when the system changes the shown theme", () => {
    const { frameWindow, sent, rethemed } = renderThemeShell({
      shown: "light",
      chosen: undefined,
    });
    post({ data: message, origin: app, source: frameWindow });
    sent.mockClear();
    rethemed({ shown: "dark", chosen: undefined });

    expect(sent).toHaveBeenCalledOnce();
    expect(sent).toHaveBeenCalledWith({ type: "poc:theme", theme: null }, app);
  });

  it("ignores first messages from other origins and other windows", () => {
    const { frameWindow, sent } = renderThemeShell({
      shown: "dark",
      chosen: "dark",
    });
    post({
      data: message,
      origin: "https://evil.example",
      source: frameWindow,
    });
    post({ data: message, origin: app, source: window });

    expect(sent).not.toHaveBeenCalled();
  });
});

describe("useFrameLeaveWarning", () => {
  let warning: ReturnType<typeof useFrameLeaveWarning>;

  function LeavingShell({ load }: { load: string }) {
    const frame = useRef<HTMLIFrameElement>(null);
    const current = useFrameLeaveWarning(frame, app);
    useEffect(() => {
      warning = current;
    });
    return <iframe key={load} ref={frame} title="app" />;
  }

  function renderLeaving() {
    const { getByTitle, rerender } = render(<LeavingShell load="first" />);
    return {
      say: (
        data: unknown,
        { origin = app, source }: { origin?: string; source?: Window } = {},
      ) =>
        post({
          data,
          origin,
          source:
            source ?? (getByTitle("app") as HTMLIFrameElement).contentWindow,
        }),
      replace: () => rerender(<LeavingShell load="second" />),
    };
  }

  it("has what the App in the frame last said it has to lose", () => {
    const { say } = renderLeaving();
    expect(warning()).toBeUndefined();

    say(leaveWarningMessage(true, "A draft"));
    expect(warning()).toMatchObject({ message: "A draft" });

    say(leaveWarningMessage(false));
    expect(warning()).toBeUndefined();
  });

  it("forgets it once the frame is replaced", () => {
    const { say, replace } = renderLeaving();
    say(leaveWarningMessage(true));
    replace();

    expect(warning()).toBeUndefined();
  });

  it("ignores other origins and other windows", () => {
    const { say } = renderLeaving();
    say(leaveWarningMessage(true), { origin: "https://evil.example" });
    say(leaveWarningMessage(true), { source: window });

    expect(warning()).toBeUndefined();
  });
});
