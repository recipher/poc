import { act, render } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";

import { locationMessage, signInRequired, signOutRequired } from "./message";
import {
  useFrameLocation,
  useFrameReady,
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
      expect(post).toHaveBeenCalledWith({ type: "poc:report-location" }, app);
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
  ])("fires for %s from the framed app", (_, data) => {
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
