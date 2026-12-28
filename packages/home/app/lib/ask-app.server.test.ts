// @vitest-environment node
import { credentialContext } from "@poc/auth/react-router.server";
import { RouterContextProvider } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";

import { askApp, limitAnswers } from "./ask-app.server.ts";
import { auth } from "./auth.server.ts";

const links = vi.hoisted(() => ({
  Entities: { url: "https://entities.poc.example" },
  Files: { url: "https://files.poc.example" },
  Time: { url: "" },
}));
vi.mock("sst", () => ({ Resource: links }));

const send = vi.fn<typeof fetch>();
const sign = vi.fn();
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.restoreAllMocks();
  links.Entities.url = "https://entities.poc.example";
  vi.stubGlobal("fetch", send.mockReset());
  sign.mockReset().mockImplementation(async (app: string) => ({
    kind: "credential",
    credential: `for ${app}`,
  }));
  vi.spyOn(auth.maintenance, "apps").mockResolvedValue({});
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});

/** Reads `{ count }`, and nothing else. */
const readCount = (body: unknown) => {
  const { count } = body as { count?: unknown };
  return typeof count === "number" ? count : undefined;
};

function ask(
  app: Parameters<typeof askApp>[1] = "entities",
  options?: Parameters<typeof askApp>[3],
) {
  const context = new RouterContextProvider();
  context.set(credentialContext, sign);
  return askApp(context, app, readCount, options);
}

it("asks the App's GET /home with a credential signed for it, and gives what it answered", async () => {
  send.mockResolvedValue(Response.json({ count: 4 }));

  expect(await ask()).toEqual({ kind: "data", data: 4 });

  expect(send).toHaveBeenCalledOnce();
  const [url, init] = send.mock.calls[0];
  expect(String(url)).toBe("https://entities.poc.example/home");
  expect(init).toMatchObject({
    redirect: "manual",
    headers: { "X-Poc-Credential": "for entities" },
  });
  expect(warn).not.toHaveBeenCalled();
});

it("asks Files at its own address, with a credential for it alone", async () => {
  send.mockResolvedValue(Response.json({ count: 2 }));

  expect(await ask("files")).toEqual({ kind: "data", data: 2 });

  const [url, init] = send.mock.calls[0];
  expect(String(url)).toBe("https://files.poc.example/home");
  expect(init?.headers).toMatchObject({ "X-Poc-Credential": "for files" });
});

it("puts what it's given in the query, leaving out what's undefined", async () => {
  send.mockImplementation(async () => Response.json({ count: 4 }));

  await ask("entities", { query: { account: "01A&B" } });
  await ask("entities", { query: { account: undefined } });

  expect(send.mock.calls.map(([url]) => String(url))).toEqual([
    "https://entities.poc.example/home?account=01A%26B",
    "https://entities.poc.example/home",
  ]);
});

it("doesn't ask an App under Maintenance, and says what the operator did", async () => {
  vi.mocked(auth.maintenance.apps).mockResolvedValue({
    entities: {
      since: "2027-06-10T09:00:00Z",
      until: "2027-06-10T11:00:00Z",
      message: "Back soon",
    },
  });

  expect(await ask()).toEqual({
    kind: "maintenance",
    until: "2027-06-10T11:00:00Z",
    message: "Back soon",
  });
  expect(send).not.toHaveBeenCalled();
  expect(sign).not.toHaveBeenCalled();
});

it("takes the App's own word that it's under Maintenance", async () => {
  send.mockResolvedValue(
    Response.json({ error: "maintenance", maintenance: true }, { status: 503 }),
  );

  expect(await ask()).toEqual({ kind: "maintenance" });
});

it("leaves out an App with no address on this stage, asking nothing", async () => {
  expect(await ask("time")).toEqual({ kind: "absent" });
  expect(send).not.toHaveBeenCalled();
  expect(sign).not.toHaveBeenCalled();
});

it.each(["no-id-token", "not-configured"])(
  "leaves out what it can't sign for (%s), and logs why",
  async (reason) => {
    sign.mockResolvedValue({ kind: "unavailable", reason });

    expect(await ask()).toEqual({ kind: "absent" });
    expect(send).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      `Home asked entities for nothing: ${reason}.`,
    );
  },
);

it.each([
  ["a 404", () => new Response("Not found", { status: 404 })],
  [
    "its sign-in page",
    () =>
      new Response("<!doctype html>", {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }),
  ],
  [
    "a redirect to its sign-in",
    () => new Response(null, { status: 302, headers: { Location: "/auth" } }),
  ],
])(
  "leaves out an App a deploy behind, which answers with %s, and logs it",
  async (_, answer) => {
    send.mockResolvedValue(answer());

    expect(await ask()).toEqual({ kind: "absent" });
    expect(warn).toHaveBeenCalledWith("entities has no GET /home for Home.");
  },
);

it.each([
  ["a 401", () => Response.json({ error: "credential" }, { status: 401 })],
  ["a 403", () => Response.json({ error: "not_permitted" }, { status: 403 })],
  ["a 500", () => new Response("<h1>Oops</h1>", { status: 500 })],
  [
    "a 503 that isn't Maintenance",
    () => Response.json({ error: "unavailable" }, { status: 503 }),
  ],
  [
    "a 503 from in front of it",
    () => new Response("Service Unavailable", { status: 503 }),
  ],
  ["another shape", () => Response.json({ count: "four" })],
  ["null", () => Response.json(null)],
  [
    "JSON cut short",
    () =>
      new Response('{"cou', {
        headers: { "Content-Type": "application/json" },
      }),
  ],
])("fails, logged, on %s", async (_, answer) => {
  send.mockResolvedValue(answer());

  expect(await ask()).toEqual({ kind: "failed" });
  expect(warn).toHaveBeenCalledOnce();
});

it("fails when the network does, or its credential can't be signed, never rejecting", async () => {
  send.mockRejectedValue(new TypeError("fetch failed"));
  expect(await ask()).toEqual({ kind: "failed" });

  sign.mockRejectedValue(new Error("no key"));
  expect(await ask()).toEqual({ kind: "failed" });
  expect(warn).toHaveBeenCalledTimes(2);
});

it("counts the 25 seconds from the request's start, not from when it asks", async () => {
  const gaveUp = AbortSignal.abort(new DOMException("Late", "TimeoutError"));
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(gaveUp);
  const context = new RouterContextProvider();
  context.set(credentialContext, sign);
  limitAnswers({ context } as never, vi.fn());
  expect(timeout).toHaveBeenCalledExactlyOnceWith(25_000);
  send.mockImplementation(async (_, init) => {
    init!.signal!.throwIfAborted();
    return Response.json({ count: 4 });
  });

  expect(await askApp(context, "entities", readCount)).toEqual({
    kind: "failed",
  });
  expect(timeout).toHaveBeenCalledOnce();
});

it("gives up after 25 seconds, on an answer that never comes or never ends", async () => {
  const giveUp = new AbortController();
  const timeout = vi
    .spyOn(AbortSignal, "timeout")
    .mockReturnValue(giveUp.signal);
  send.mockImplementation(
    (_, init) =>
      new Promise((_resolve, reject) => {
        const { signal } = init!;
        signal!.addEventListener("abort", () => reject(signal!.reason));
      }),
  );

  const asked = ask();
  await vi.waitFor(() => expect(send).toHaveBeenCalled());
  giveUp.abort(new DOMException("Timed out", "TimeoutError"));

  expect(await asked).toEqual({ kind: "failed" });
  expect(timeout).toHaveBeenCalledWith(25_000);
  expect(warn).toHaveBeenCalledWith(
    "Home got nothing from entities: TimeoutError.",
  );
});
