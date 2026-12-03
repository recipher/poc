import { act, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import AppFrame, { loader } from "./app-frame";

vi.mock("sst", () => ({
  Resource: {
    Home: { url: "https://poc-home.example" },
    Worker: { url: "https://poc-worker.example" },
    Account: { url: "https://poc-account.example" },
  },
}));

function load(path: string) {
  const url = new URL(path, "https://poc.example");
  const [, app = "", ...rest] = url.pathname.split("/");
  return loader({
    params: { app, "*": rest.join("/") },
    request: new Request(url),
  } as Parameters<typeof loader>[0]);
}

describe("app frame loader", () => {
  it("frames the app's root", () => {
    expect(load("/home")).toEqual({
      slug: "home",
      label: "Home",
      origin: "https://poc-home.example",
      src: "https://poc-home.example/",
    });
  });

  it("passes the deeper path and query through to the app", () => {
    expect(load("/worker/jobs/42?x=1").src).toBe(
      "https://poc-worker.example/jobs/42?x=1",
    );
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
  src: "https://poc-worker.example/",
} as const;

function renderFrame() {
  const element = (
    <AppFrame {...({ loaderData: worker } as Parameters<typeof AppFrame>[0])} />
  );
  const router = createMemoryRouter([{ path: "*", element }], {
    initialEntries: ["/worker"],
  });
  render(<RouterProvider router={router} />);
  return { router, frame: screen.getByTitle("Worker") as HTMLIFrameElement };
}

describe("AppFrame", () => {
  it("shows the app in a titled frame", () => {
    const { frame } = renderFrame();

    expect(frame).toHaveAttribute("src", "https://poc-worker.example/");
  });

  it("mirrors the app's location and title without reloading it", () => {
    const { frame } = renderFrame();
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: worker.origin,
          source: frame.contentWindow,
          data: {
            type: "poc:location",
            path: "/jobs/42",
            search: "?x=1",
            hash: "",
            title: "Job 42",
          },
        }),
      );
    });

    expect(window.location.pathname + window.location.search).toBe(
      "/worker/jobs/42?x=1",
    );
    expect(document.title).toBe("Job 42");
    expect(screen.getByTitle("Worker")).toBe(frame);
  });

  it("reloads the app when Core navigates, even to the same app", async () => {
    const { router, frame } = renderFrame();
    await act(() => router.navigate("/worker"));

    expect(screen.getByTitle("Worker")).not.toBe(frame);
  });
});
