import { describe, expect, it } from "vitest";

import { httpAppTools } from "./client.ts";

/** A client whose `fetch` answers with `answer`, and what it was sent. */
function setUp(answer: () => Response | Promise<Response>) {
  const requests: { url: string; init: RequestInit }[] = [];
  const tools = httpAppTools({
    urlOf: (app) =>
      app === "worker" ? "https://worker.poc.example" : undefined,
    fetch: (async (url: URL, init: RequestInit) => {
      requests.push({ url: String(url), init });
      return answer();
    }) as typeof fetch,
  });
  return { tools, requests };
}

const json = (body: unknown, status = 200) => Response.json(body, { status });

describe("httpAppTools", () => {
  it("lists an App's Tools from its own origin, with the credential and never a redirect followed", async () => {
    const { tools, requests } = setUp(() =>
      json({ tools: [{ name: "find_workers" }] }),
    );

    expect(await tools.list("worker", "the-credential")).toEqual({
      kind: "listed",
      tools: [{ name: "find_workers" }],
    });
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe("https://worker.poc.example/tools");
    expect(requests[0].init).toMatchObject({
      method: "GET",
      redirect: "manual",
      headers: { "X-Poc-Credential": "the-credential" },
    });
  });

  it("runs a Tool by name with its input, and answers its result", async () => {
    const { tools, requests } = setUp(() => json({ result: { total: 2 } }));

    expect(
      await tools.run(
        "worker",
        { name: "find_workers", input: { query: "kenji" } },
        "the-credential",
      ),
    ).toEqual({ kind: "result", result: { total: 2 } });
    expect(requests[0].url).toBe(
      "https://worker.poc.example/tools/find_workers",
    );
    expect(requests[0].init.method).toBe("POST");
    expect(JSON.parse(requests[0].init.body as string)).toEqual({
      input: { query: "kenji" },
    });
  });

  it("sends a call's step, and answers what the Tool would do", async () => {
    const proposal = {
      action: "Request Leave",
      summary: "Annual leave, Tue 22 to Wed 23 Dec, 2 days",
      fingerprint: "f1",
    };
    const { tools, requests } = setUp(() => json({ proposal }));

    expect(
      await tools.run(
        "worker",
        { name: "request_leave", input: { days: 2 }, step: "propose" },
        "c",
      ),
    ).toEqual({ kind: "proposal", proposal });
    expect(JSON.parse(requests[0].init.body as string)).toEqual({
      input: { days: 2 },
      step: "propose",
    });
  });

  it("sends the do step's key and fingerprint", async () => {
    const { tools, requests } = setUp(() =>
      json({ result: { requested: true } }),
    );
    const call = {
      input: { days: 2 },
      step: "do",
      key: "01K",
      fingerprint: "f1",
    } as const;

    expect(
      await tools.run("worker", { name: "request_leave", ...call }, "c"),
    ).toEqual({ kind: "result", result: { requested: true } });
    expect(JSON.parse(requests[0].init.body as string)).toEqual(call);
  });

  it("reads a proposal missing its action, summary or fingerprint as unreadable", async () => {
    const { tools } = setUp(() =>
      json({ proposal: { action: "Request Leave", summary: "2 days" } }),
    );

    expect(
      await tools.run(
        "worker",
        { name: "request_leave", step: "propose" },
        "c",
      ),
    ).toEqual({ kind: "unavailable", why: "unreadable" });
  });

  it("answers a proposal's link with it, and reads one that isn't a string as unreadable", async () => {
    const proposal = { action: "Request Leave", summary: "2 days" };
    const linked = { ...proposal, fingerprint: "f1", link: "/time/mine" };
    const ask = (answered: unknown) =>
      setUp(() => json({ proposal: answered })).tools.run(
        "worker",
        { name: "request_leave", step: "propose" },
        "c",
      );

    expect(await ask(linked)).toEqual({ kind: "proposal", proposal: linked });
    expect(await ask({ ...linked, link: 7 })).toEqual({
      kind: "unavailable",
      why: "unreadable",
    });
  });

  it("answers a Tool's refusal", async () => {
    const refusal = { reason: "not_found", message: "No such Worker." };
    const { tools } = setUp(() => json({ refusal }));

    expect(await tools.run("worker", { name: "get_worker" }, "c")).toEqual({
      kind: "refusal",
      refusal,
    });
  });

  it("reads a reason it doesn't know as `refused`, since a reason is logged and an App could put anything there", async () => {
    const { tools } = setUp(() =>
      json({ refusal: { reason: "Kenji Watanabe", message: "Not now." } }),
    );

    expect(await tools.run("worker", { name: "get_worker" }, "c")).toEqual({
      kind: "refusal",
      refusal: { reason: "refused", message: "Not now." },
    });
  });

  it.each([
    [401, { error: "credential" }, { kind: "credential" }],
    [403, { error: "not_permitted" }, { kind: "not_permitted" }],
    [404, { error: "no_such_tool" }, { kind: "no_such_tool" }],
    [503, { error: "maintenance", maintenance: true }, { kind: "maintenance" }],
    // The App's own word that it ran nothing: FGA didn't answer it.
    [
      503,
      { error: "unavailable" },
      { kind: "unavailable", why: "status", status: 503, ranNothing: true },
    ],
    // Whatever sits in front of the App, which says nothing of the App.
    [503, null, { kind: "unavailable", why: "status", status: 503 }],
    [
      503,
      { message: "Service Unavailable" },
      { kind: "unavailable", why: "status", status: 503 },
    ],
    [302, null, { kind: "unavailable", why: "status", status: 302 }],
    [500, null, { kind: "unavailable", why: "status", status: 500 }],
  ])("reads a %i with %j as %j", async (status, body, outcome) => {
    const { tools } = setUp(() => json(body, status));

    expect(await tools.run("worker", { name: "find_workers" }, "c")).toEqual(
      outcome,
    );
    expect(await tools.list("worker", "c")).toEqual(outcome);
  });

  it("reads a 200 that isn't the envelope's as unreadable", async () => {
    const { tools } = setUp(() => new Response("<html>", { status: 200 }));

    const unreadable = { kind: "unavailable", why: "unreadable" };
    expect(await tools.run("worker", { name: "find_workers" }, "c")).toEqual(
      unreadable,
    );
    expect(await tools.list("worker", "c")).toEqual(unreadable);
  });

  it("reads a failed request as the network's, and an aborted one as aborted", async () => {
    const { tools } = setUp(() =>
      Promise.reject(new TypeError("fetch failed")),
    );

    expect(await tools.list("worker", "c")).toEqual({
      kind: "unavailable",
      why: "network",
    });
    expect(await tools.list("worker", "c", AbortSignal.abort())).toEqual({
      kind: "unavailable",
      why: "aborted",
    });
  });

  it("asks an App at a hostname under localhost at localhost itself, on its port", async () => {
    const requests: string[] = [];
    const tools = httpAppTools({
      urlOf: () => "http://worker.poc.localhost:5174",
      fetch: (async (url: URL) => {
        requests.push(String(url));
        return json({ tools: [] });
      }) as typeof fetch,
    });

    await tools.list("worker", "c");

    expect(requests).toEqual(["http://localhost:5174/tools"]);
  });

  it("asks nothing of an App with no address on this stage", async () => {
    const { tools, requests } = setUp(() => json({ tools: [] }));

    expect(await tools.list("time", "c")).toEqual({
      kind: "unavailable",
      why: "network",
    });
    expect(requests).toEqual([]);
  });
});
