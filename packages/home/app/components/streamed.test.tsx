import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { AppAnswer } from "../lib/app-answer";
import { deferred } from "../test/deferred";
import { Streamed } from "./streamed";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

type Answer = AppAnswer<number>;
const data = (count: number): Answer => ({ kind: "data", data: count });

const page = (from: Promise<Answer>) => (
  <Streamed from={from}>
    {({ answer, waiting, slow }) => (
      <p>
        {answer?.kind === "data" ? answer.data : (answer?.kind ?? "nothing")}
        {waiting && ", waiting"}
        {slow && ", slow"}
      </p>
    )}
  </Streamed>
);

const shown = () => screen.getByRole("paragraph").textContent;
/** Lets `time` milliseconds go by, and what they settle render. */
const wait = (time = 0) => act(() => vi.advanceTimersByTimeAsync(time));

it("shows there's no answer, then the answer once it comes", async () => {
  const first = deferred<Answer>();
  render(page(first.promise));
  await wait();
  expect(shown()).toBe("nothing, waiting");

  first.resolve(data(4));
  await wait();
  expect(shown()).toBe("4");
});

it("keeps the last answer while the page asks again, then shows the new one", async () => {
  const { rerender } = render(page(Promise.resolve(data(4))));
  await wait();
  const second = deferred<Answer>();
  const paragraph = screen.getByRole("paragraph");

  rerender(page(second.promise));
  await wait();
  expect(shown()).toBe("4, waiting");

  second.resolve(data(5));
  await wait();
  expect(shown()).toBe("5");
  // The same element, so focus within it stays put.
  expect(screen.getByRole("paragraph")).toBe(paragraph);
});

it("doesn't show an answer that comes after the page has asked again", async () => {
  const first = deferred<Answer>();
  const { rerender } = render(page(first.promise));
  await wait();
  rerender(page(Promise.resolve(data(5))));
  await wait();

  first.resolve(data(4));
  await wait();
  expect(shown()).toBe("5");
});

it("says the App is slow after 5 seconds, however often it's asked meanwhile, until it answers", async () => {
  const never = () => new Promise<Answer>(() => {});
  const { rerender } = render(page(never()));
  await wait(3000);
  rerender(page(never()));
  await wait(1999);
  expect(shown()).toBe("nothing, waiting");

  await wait(1);
  expect(shown()).toBe("nothing, waiting, slow");

  rerender(page(Promise.resolve(data(4))));
  await wait();
  expect(shown()).toBe("4");

  rerender(page(never()));
  await wait();
  expect(shown()).toBe("4, waiting");
});

it("takes a stream cut short, as when the connection drops, for a failed answer", async () => {
  const cut = deferred<Answer>();
  render(page(cut.promise));
  await wait();

  cut.reject(new Error("Server Timeout"));
  await wait();
  expect(shown()).toBe("failed");
});
