import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bridgeDocument, bridgeFallbackScript } from "./bridge";

const shellOrigin = "https://shell.example";
const signOutUrl =
  "https://auth.example/oidc/logout?client_id=shell&post_logout_redirect_uri=https%3A%2F%2Fshell.example%2F";
const appSlugs = ["home", "worker", "account"];
const options = { shellOrigin, slug: "worker", signOutUrl, appSlugs };

/** Runs the bridge's script the way the browser would: on its own. */
function runBridge(bridgeOptions = options) {
  const html = bridgeDocument(bridgeOptions);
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
      "https://shell.example/worker/jobs/42?x=1&_shell=bridge#notes",
    );
    expect(document.body.children).toHaveLength(1);
  });

  it("frames the shell at the bare slug for the app's root", () => {
    history.replaceState(null, "", "/");
    const frame = runBridge();

    expect(frame.src).toBe("https://shell.example/worker?_shell=bridge");
  });

  it("follows the app's location and title as the shell relays them", () => {
    const frame = runBridge();
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: shellOrigin,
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
        origin: shellOrigin,
        source: window,
        data,
      }),
    );

    expect(location.pathname).toBe("/jobs/42");
  });

  describe("when a silent sign-in fails", () => {
    const appOrigin = "https://worker.example";

    /** Where the bridge's script sends its window. */
    function watchNavigation() {
      const assign = vi.fn();
      vi.stubGlobal("location", { origin: appOrigin, assign });
      return assign;
    }

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    function postFromShell(frame: HTMLIFrameElement, data: unknown) {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: shellOrigin,
          source: frame.contentWindow,
          data,
        }),
      );
    }

    it("signs the app in at the top level, back to the Own URL", () => {
      const frame = runBridge();
      const assign = watchNavigation();
      postFromShell(frame, {
        type: "poc:sign-in-required",
        client: "app",
        path: "/jobs/43",
        search: "?y=2",
      });

      expect(assign).toHaveBeenCalledWith(
        `/auth/login?returnTo=${encodeURIComponent(`${appOrigin}/jobs/43?y=2`)}`,
      );
    });

    it("signs the bridged shell in at the top level, as the shell, back to the Own URL", () => {
      const frame = runBridge();
      const assign = watchNavigation();
      postFromShell(frame, {
        type: "poc:sign-in-required",
        client: "shell",
        path: "/worker/jobs/43",
        search: "?y=2&_shell=bridge",
      });
      postFromShell(frame, {
        type: "poc:sign-in-required",
        client: "shell",
        path: "/worker",
        search: "?_shell=bridge",
      });

      expect(assign.mock.calls).toEqual([
        [
          `${shellOrigin}/auth/login?returnTo=${encodeURIComponent(`${appOrigin}/jobs/43?y=2`)}`,
        ],
        [
          `${shellOrigin}/auth/login?returnTo=${encodeURIComponent(`${appOrigin}/`)}`,
        ],
      ]);
    });

    it("ignores requests from anywhere but the shell's frame, and malformed ones", () => {
      const frame = runBridge();
      const assign = watchNavigation();
      const data = {
        type: "poc:sign-in-required",
        client: "app",
        path: "/jobs/43",
        search: "",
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
          origin: shellOrigin,
          source: window,
          data,
        }),
      );
      postFromShell(frame, { ...data, client: "other" });
      postFromShell(frame, { ...data, path: 42 });

      expect(assign).not.toHaveBeenCalled();
    });
  });

  describe("when a sign-out was abandoned", () => {
    const signOutRequired = { type: "poc:sign-out-required" };

    /** Where the bridge's script sends its window. */
    function watchNavigation() {
      const assign = vi.fn();
      vi.stubGlobal("location", { origin: "https://worker.example", assign });
      return assign;
    }

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("finishes the sign-out at Auth0 when the shell's frame asks", () => {
      const frame = runBridge();
      const assign = watchNavigation();
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: shellOrigin,
          source: frame.contentWindow,
          data: signOutRequired,
        }),
      );

      expect(assign).toHaveBeenCalledExactlyOnceWith(signOutUrl);
    });

    it("ignores requests from anywhere but the shell's frame", () => {
      const frame = runBridge();
      const assign = watchNavigation();
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://evil.example",
          source: frame.contentWindow,
          data: signOutRequired,
        }),
      );
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: shellOrigin,
          source: window,
          data: signOutRequired,
        }),
      );

      expect(assign).not.toHaveBeenCalled();
    });
  });

  describe("when the App follows a link to another App", () => {
    const request = {
      type: "poc:navigate",
      slug: "account",
      path: "/accounts/7",
      search: "?x=1",
      hash: "#top",
    };

    /** Where the bridge's script sends its window. */
    function watchNavigation() {
      const assign = vi.fn();
      vi.stubGlobal("location", { origin: "https://worker.example", assign });
      return assign;
    }

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    function postFromShell(
      frame: HTMLIFrameElement,
      data: unknown,
      origin = shellOrigin,
      source: Window | null = frame.contentWindow,
    ) {
      window.dispatchEvent(
        new MessageEvent("message", { origin, source, data }),
      );
    }

    it("leaves for the target's Shell URL, as the Shell passes it up", () => {
      const frame = runBridge();
      const assign = watchNavigation();
      postFromShell(frame, request);

      expect(assign).toHaveBeenCalledExactlyOnceWith(
        "https://shell.example/account/accounts/7?x=1#top",
      );
    });

    it("leaves for the bare slug for an App's root", () => {
      const frame = runBridge();
      const assign = watchNavigation();
      postFromShell(frame, { ...request, path: "/", search: "", hash: "" });

      expect(assign).toHaveBeenCalledExactlyOnceWith(
        "https://shell.example/account",
      );
    });

    it("goes nowhere for an unknown App, a malformed path or a request from anywhere but the shell's frame", () => {
      const frame = runBridge();
      const assign = watchNavigation();
      postFromShell(frame, { ...request, slug: "/evil.example" });
      postFromShell(frame, { ...request, slug: "", path: "//evil.example" });
      postFromShell(frame, { ...request, slug: 42 });
      postFromShell(frame, { ...request, slug: "nowhere" });
      postFromShell(frame, { ...request, path: "accounts/7" });
      postFromShell(frame, { ...request, path: "//accounts/7" });
      postFromShell(frame, { ...request, path: "/\\accounts/7" });
      postFromShell(frame, { ...request, search: "x=1" });
      postFromShell(frame, request, "https://evil.example");
      postFromShell(frame, request, shellOrigin, window);

      expect(assign).not.toHaveBeenCalled();
    });

    it("goes only to the Apps it's given", () => {
      const frame = runBridge({ ...options, appSlugs: ["worker", "ledger"] });
      const assign = watchNavigation();
      postFromShell(frame, request);
      postFromShell(frame, { ...request, slug: "ledger" });

      expect(assign).toHaveBeenCalledExactlyOnceWith(
        "https://shell.example/ledger/accounts/7?x=1#top",
      );
    });
  });

  it("can't be broken out of by its arguments", () => {
    expect(
      bridgeDocument({
        shellOrigin,
        slug: "</script><script>alert(1)",
        appSlugs,
      }),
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
