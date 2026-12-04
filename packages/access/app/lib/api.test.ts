import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "./api";

/** The response Access's API gives the next `fetch`. */
function answer(status: number, body?: unknown) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    body === undefined
      ? new Response(null, { status })
      : Response.json(body, { status }),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const reload = vi.fn();

beforeEach(() => {
  vi.stubGlobal("window", { location: { reload } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  reload.mockReset();
});

describe("api", () => {
  it("answers with the API's JSON", async () => {
    const fetch = answer(200, { users: [] });

    await expect(api("/api/users")).resolves.toEqual({ users: [] });
    expect(fetch).toHaveBeenCalledWith(
      "/api/users",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("sends a mutation's body as JSON", async () => {
    const fetch = answer(200, {});

    await api("/api/users/bob", { method: "PATCH", body: { blocked: true } });

    const [, init] = fetch.mock.calls[0];
    expect(init?.method).toBe("PATCH");
    expect(new Headers(init?.headers).get("Content-Type")).toBe(
      "application/json",
    );
    expect(init?.body).toBe('{"blocked":true}');
  });

  it("throws a refusal's status and message", async () => {
    answer(409, { error: "You can't block yourself." });

    const refused = api("/api/users/alice", {
      method: "PATCH",
      body: { blocked: true },
    });

    await expect(refused).rejects.toEqual(
      new ApiError(409, "You can't block yourself."),
    );
    await expect(refused).rejects.toMatchObject({ status: 409 });
  });

  it("throws the status text for a refusal without a body", async () => {
    answer(502);

    await expect(api("/api/users")).rejects.toMatchObject({ status: 502 });
  });

  describe("without a Session", () => {
    it("reloads the document, and never settles, so nothing shows an error", async () => {
      answer(401, { error: "sign-in required" });

      const settled = vi.fn();
      void api("/api/users").then(settled, settled);
      await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(settled).not.toHaveBeenCalled();
    });
  });
});
