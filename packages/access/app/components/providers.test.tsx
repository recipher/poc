import { useQuery } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../lib/api";
import { Providers } from "./providers";

/** A query that fails as `fail` says, showing its error when it gives up. */
function Failing({ name, fail }: { name: string; fail: () => never }) {
  const { error } = useQuery({ queryKey: [name], queryFn: fail });
  return error ? <p role="alert">{error.message}</p> : null;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("Access's queries", () => {
  it("never retry a refusal", async () => {
    const fail = vi.fn((): never => {
      throw new ApiError(404, "No such User");
    });
    render(
      <Providers>
        <Failing name="refused" fail={fail} />
      </Providers>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("No such User");
    expect(fail).toHaveBeenCalledTimes(1);
  });

  it("retry any other failure twice", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fail = vi.fn((): never => {
      throw new ApiError(502, "Auth0 is down");
    });
    render(
      <Providers>
        <Failing name="failed" fail={fail} />
      </Providers>,
    );

    await vi.waitFor(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
      expect(screen.getByRole("alert")).toHaveTextContent("Auth0 is down");
    });
    expect(fail).toHaveBeenCalledTimes(3);
  });

  it("refetch when the window regains focus", async () => {
    let calls = 0;
    function Counted() {
      const { data } = useQuery({
        queryKey: ["counted"],
        queryFn: () => ++calls,
        staleTime: 0,
      });
      return <p>Fetched {data}</p>;
    }
    render(
      <Providers>
        <Counted />
      </Providers>,
    );
    expect(await screen.findByText("Fetched 1")).toBeVisible();

    window.dispatchEvent(new Event("focus"));

    expect(await screen.findByText("Fetched 2")).toBeVisible();
  });
});
