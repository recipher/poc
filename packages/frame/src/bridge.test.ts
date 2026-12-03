import { beforeEach, describe, expect, it } from "vitest";

import { bridgeDocument, bridgeFallbackScript } from "./bridge";

const platformOrigin = "https://platform.example";
const options = { platformOrigin, slug: "worker" };

/** Runs the bridge's script the way the browser would: on its own. */
function runBridge() {
  const html = bridgeDocument(options);
  const script = /<script>(.*)<\/script>/s.exec(html)?.[1];
  if (!script) throw new Error("no script in the bridge document");
  new Function(script)();
  const frame = document.querySelector("iframe");
  if (!frame) throw new Error("no frame in the bridge");
  return frame;
}

beforeEach(() => {
  history.replaceState(null, "", "/jobs/42?x=1#notes");
  document.title = "";
});

describe("bridge", () => {
  it("frames the shell at this app's location, marked as bridged", () => {
    const frame = runBridge();

    expect(frame.src).toBe(
      "https://platform.example/worker/jobs/42?x=1&_shell=bridge#notes",
    );
    expect(document.body.children).toHaveLength(1);
  });

  it("frames the shell at the bare slug for the app's root", () => {
    history.replaceState(null, "", "/");
    const frame = runBridge();

    expect(frame.src).toBe("https://platform.example/worker?_shell=bridge");
  });

  it("follows the app's location and title as the shell relays them", () => {
    const frame = runBridge();
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: platformOrigin,
        source: frame.contentWindow,
        data: {
          type: "poc:location",
          path: "/jobs/43",
          search: "",
          hash: "#top",
          title: "Job 43",
        },
      }),
    );

    expect(location.pathname + location.search + location.hash).toBe(
      "/jobs/43#top",
    );
    expect(document.title).toBe("Job 43");
  });

  it("ignores messages from anywhere but the shell's frame", () => {
    const frame = runBridge();
    const data = {
      type: "poc:location",
      path: "/elsewhere",
      search: "",
      hash: "",
      title: "Nope",
    };
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://evil.example",
        source: frame.contentWindow,
        data,
      }),
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: platformOrigin,
        source: window,
        data,
      }),
    );

    expect(location.pathname).toBe("/jobs/42");
  });

  it("can't be broken out of by its arguments", () => {
    expect(
      bridgeDocument({ platformOrigin, slug: "</script><script>alert(1)" }),
    ).not.toContain("</script><script>alert");
  });
});

describe("bridgeFallbackScript", () => {
  it("leaves a framed app alone", () => {
    // jsdom's window is its own top, so fake being framed.
    const top = Object.getOwnPropertyDescriptor(window, "top");
    Object.defineProperty(window, "top", { value: {}, configurable: true });
    try {
      document.body.innerHTML = "<main>App</main>";
      new Function(bridgeFallbackScript(options))();
      expect(document.querySelector("main")).not.toBeNull();
    } finally {
      if (top) Object.defineProperty(window, "top", top);
    }
  });
});
