import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import AppFrame, { loader } from "./app-frame";

vi.mock("sst", () => ({
  Resource: {
    Home: { url: "https://poc.example/_apps/home" },
    Worker: { url: "https://poc.example/_apps/worker" },
    Account: { url: "https://poc.example/_apps/account" },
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
      src: "https://poc.example/_apps/home/",
    });
  });

  it("passes the deeper path and query through to the app", () => {
    expect(load("/worker/jobs/42?x=1").src).toBe(
      "https://poc.example/_apps/worker/jobs/42?x=1",
    );
  });

  it("responds 404 for an unknown app", () => {
    expect(() => load("/nope")).toThrow(
      expect.objectContaining({ init: { status: 404 } }),
    );
  });
});

describe("AppFrame", () => {
  it("shows the app in a titled frame", () => {
    render(
      <AppFrame
        {...({
          loaderData: {
            slug: "worker",
            label: "Worker",
            src: "https://poc.example/_apps/worker/",
          },
        } as Parameters<typeof AppFrame>[0])}
      />,
    );

    expect(screen.getByTitle("Worker")).toHaveAttribute(
      "src",
      "https://poc.example/_apps/worker/",
    );
  });
});
