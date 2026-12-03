import { act, render } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";

import { locationMessage } from "./message";
import { useFrameLocation } from "./receive";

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
