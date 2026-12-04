import { act, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import AppFrame, { loader } from "./app-frame";

vi.mock("sst", () => ({
  Resource: {
    Home: { url: "https://poc-home.example" },
    Worker: { url: "https://poc-worker.example" },
    Account: { url: "https://poc-account.example" },
  },
}));

/** Auth0's sign-out for the Shell's client, from the Shell's sign-in. */
const { signOutUrl } = vi.hoisted(() => ({
  signOutUrl:
    "https://auth.example/oidc/logout?client_id=shell&post_logout_redirect_uri=https%3A%2F%2Fpoc.example%2F",
}));

vi.mock("../lib/auth.server", () => ({ auth: { signOutUrl } }));

function load(path: string, dest = "iframe") {
  const url = new URL(path, "https://poc.example");
  const [, app = "", ...rest] = url.pathname.split("/");
  return loader({
    params: { app, "*": rest.join("/") },
    request: new Request(url, { headers: { "Sec-Fetch-Dest": dest } }),
  } as Parameters<typeof loader>[0]);
}

describe("app frame loader", () => {
  it("frames the app's root", () => {
    expect(load("/home")).toEqual({
      slug: "home",
      label: "Home",
      origin: "https://poc-home.example",
      bridged: false,
      src: "https://poc-home.example/",
      signOutUrl,
    });
  });

  it("passes the deeper path and query through to the app", () => {
    expect(load("/worker/jobs/42?x=1").src).toBe(
      "https://poc-worker.example/jobs/42?x=1",
    );
  });

  it("notices a bridge framing the shell, and keeps the marker from the app", () => {
    const framed = load("/worker/jobs?x=1&_shell=bridge");

    expect(framed.bridged).toBe(true);
    expect(framed.src).toBe("https://poc-worker.example/jobs?x=1");
  });

  it("ignores the marker on a top-level load", () => {
    expect(load("/worker?_shell=bridge", "document").bridged).toBe(false);
  });

  it("responds 404 for an unknown app", () => {
    expect(() => load("/nope")).toThrow(
      expect.objectContaining({ init: { status: 404 } }),
    );
  });
});

const worker = {
  slug: "worker",
  label: "Worker",
  origin: "https://poc-worker.example",
  bridged: false,
  src: "https://poc-worker.example/",
  signOutUrl,
} as const;

const jobMessage = {
  type: "poc:location",
  path: "/jobs/42",
  search: "?x=1",
  hash: "",
  title: "Job 42",
};

function renderFrame({ bridged = false } = {}) {
  const loaderData = { ...worker, bridged };
  const element = (
    <AppFrame {...({ loaderData } as Parameters<typeof AppFrame>[0])} />
  );
  const router = createMemoryRouter([{ path: "*", element }], {
    initialEntries: ["/worker"],
  });
  render(<RouterProvider router={router} />);
  return { router, frame: screen.getByTitle("Worker") as HTMLIFrameElement };
}

function postFromApp(frame: HTMLIFrameElement) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: worker.origin,
        source: frame.contentWindow,
        data: jobMessage,
      }),
    );
  });
}

describe("AppFrame", () => {
  it("shows the app in a titled frame", () => {
    const { frame } = renderFrame();

    expect(frame).toHaveAttribute("src", "https://poc-worker.example/");
  });

  it("mirrors the app's location and title without reloading it", () => {
    const { frame } = renderFrame();
    postFromApp(frame);

    expect(window.location.pathname + window.location.search).toBe(
      "/worker/jobs/42?x=1",
    );
    expect(document.title).toBe("Job 42");
    expect(screen.getByTitle("Worker")).toBe(frame);
  });

  it("passes the app's location on to the bridge framing the shell", () => {
    const post = vi.spyOn(window.parent, "postMessage");
    const { frame } = renderFrame({ bridged: true });
    postFromApp(frame);

    expect(post).toHaveBeenCalledWith(jobMessage, worker.origin);
    expect(window.location.pathname + window.location.search).toBe(
      "/worker/jobs/42?x=1&_shell=bridge",
    );
    post.mockRestore();
  });

  describe("when the app signed in to a Session that was signed out", () => {
    function postRequest(frame: HTMLIFrameElement) {
      act(() => {
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: worker.origin,
            source: frame.contentWindow,
            data: { type: "poc:sign-out-required" },
          }),
        );
      });
    }

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it("finishes the sign-out at Auth0 with the whole window", () => {
      const { frame } = renderFrame();
      const assign = vi.fn();
      vi.stubGlobal("location", { origin: "https://poc.example", assign });
      postRequest(frame);

      expect(assign).toHaveBeenCalledExactlyOnceWith(signOutUrl);
    });

    it("passes the request up unchanged to the bridge framing the shell", () => {
      const post = vi.spyOn(window.parent, "postMessage");
      const { frame } = renderFrame({ bridged: true });
      const assign = vi.fn();
      vi.stubGlobal("location", { origin: "https://poc.example", assign });
      postRequest(frame);

      expect(post).toHaveBeenCalledWith(
        { type: "poc:sign-out-required" },
        worker.origin,
      );
      expect(assign).not.toHaveBeenCalled();
    });
  });

  describe("when the app's silent sign-in fails", () => {
    const request = {
      type: "poc:sign-in-required",
      client: "app",
      path: "/jobs/42",
      search: "?x=1",
    };

    function postRequest(frame: HTMLIFrameElement) {
      act(() => {
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: worker.origin,
            source: frame.contentWindow,
            data: request,
          }),
        );
      });
    }

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it("signs in at the top level as the app, back to the Shell URL", () => {
      const { frame } = renderFrame();
      const assign = vi.fn();
      vi.stubGlobal("location", { origin: "https://poc.example", assign });
      postRequest(frame);

      expect(assign).toHaveBeenCalledWith(
        `https://poc-worker.example/auth/login?returnTo=${encodeURIComponent(
          "https://poc.example/worker/jobs/42?x=1",
        )}`,
      );
    });

    it("passes the request up unchanged to the bridge framing the shell", () => {
      const post = vi.spyOn(window.parent, "postMessage");
      const { frame } = renderFrame({ bridged: true });
      const assign = vi.fn();
      vi.stubGlobal("location", { origin: "https://poc.example", assign });
      postRequest(frame);

      expect(post).toHaveBeenCalledWith(request, worker.origin);
      expect(assign).not.toHaveBeenCalled();
    });
  });

  it("drops the marker from a top-level shell's address", () => {
    window.history.replaceState(null, "", "/worker?x=1&_shell=bridge");
    renderFrame();

    expect(window.location.search).toBe("?x=1");
  });

  it("reloads the app when the shell navigates, even to the same app", async () => {
    const { router, frame } = renderFrame();
    await act(() => router.navigate("/worker"));

    expect(screen.getByTitle("Worker")).not.toBe(frame);
  });
});
