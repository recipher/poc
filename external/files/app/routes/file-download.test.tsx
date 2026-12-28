import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { downloadPath } from "../lib/downloads";
import { viewerAddressHeader } from "../lib/viewer-address";
import { available } from "../test/checked";
import { filesDataOf } from "../test/data";
import { contextOf, type RenderOptions, renderAt } from "../test/render";
import { testStorage } from "../test/storage";
import { action } from "./file-download";

const db = await testDb<DB>();
const storage = await testStorage();
const { id, files } = await available(db, storage, {
  title: "November pay",
  holding: { "payslip.pdf": "payslip", "hours.csv": "other" },
});

/** What the route answers to `request` for the file `fileId`. */
const answer = (
  fileId: string,
  init: RequestInit,
  options: Partial<RenderOptions> = {},
) =>
  action({
    params: { fileId },
    request: new Request(`http://localhost:3000${downloadPath(fileId)}`, init),
    context: contextOf({ db, storage, ...options }),
  } as never);

const asking = (body: unknown, headers: Record<string, string> = {}) => ({
  method: "POST",
  headers: { "Content-Type": "application/json", ...headers },
  body: JSON.stringify(body),
});

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("POST /transfers/files/:fileId/download", () => {
  it("answers with a link that no cache keeps, noting where it was asked from", async () => {
    const response = await answer(
      files["payslip.pdf"]!,
      asking(
        { side: "operations_team" },
        {
          [viewerAddressHeader]: "2001:db8::7",
          "User-Agent": "Firefox/150 ".repeat(100),
        },
      ),
    );

    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      ok: true,
      value: expect.stringContaining("X-Amz-Expires=60"),
    });
    const transfer = await filesDataOf(db, storage, {
      grants: administratorGrants(),
    }).readTransfer(id);
    expect(transfer!.downloads[0]!.from).toEqual({
      networkAddress: "2001:db8::7",
      browser: "Firefox/150 ".repeat(100).slice(0, 500),
    });
  });

  it.each([
    ["another site's form", { method: "POST", body: "side=counterparty" }, 415],
    ["no side", asking({}), 400],
  ])("refuses %s", async (_, init, status) => {
    await expect(answer(files["payslip.pdf"]!, init)).rejects.toMatchObject({
      init: { status },
    });
  });

  it("finds nothing by what isn't a file's id", async () => {
    await expect(
      answer("../..", asking({ side: "operations_team" })),
    ).rejects.toMatchObject({ init: { status: 404 } });
  });
});

describe("a Transfer's page", () => {
  /** Answers the page's own requests as the route would, or with `answers`. */
  function serve(answers?: () => Promise<Response>) {
    const fetching = vi.fn(async (path: string, init: RequestInit) =>
      answers ? answers() : answer(path.split("/")[3]!, init),
    );
    vi.stubGlobal("fetch", fetching);
    return fetching;
  }

  /** The hidden frames a download has opened. */
  const frames = () => [...document.querySelectorAll("iframe")];

  /** The page, with Download pressed for `name`: what it says of that file. */
  async function pressed(name = "payslip.pdf", options = {}) {
    renderAt(`/transfers/${id}`, { db, storage, ...options });
    const button = await screen.findByRole("button", {
      name: `Download ${name}`,
    });
    fireEvent.click(button);
    return within(button.closest("li")!).getByRole("status");
  }

  const started = "Your download should have started. If it hasn’t, try again.";

  it("opens the link in a hidden frame, never showing it, and lists the Download", async () => {
    serve();
    const said = await pressed();

    await waitFor(() => expect(said).toHaveTextContent(started));
    const [frame, ...others] = frames();
    expect(others).toEqual([]);
    expect(frame).not.toBeVisible();
    expect(new URL(frame!.src).searchParams.get("X-Amz-Expires")).toBe("60");
    expect(document.body.textContent).not.toContain("X-Amz");
    expect(
      within(
        await screen.findByRole("region", { name: "Downloads" }),
      ).getAllByText("Olivia Marsh downloaded payslip.pdf").length,
    ).toBeGreaterThan(0);
  });

  it("says so when storage answers with an error, and can try again", async () => {
    const fetching = serve();
    const said = await pressed();
    await waitFor(() => expect(frames()).toHaveLength(1));

    // Only an error loads as a page.
    fireEvent.load(frames()[0]!);

    expect(said).toHaveTextContent(
      "The file couldn’t be downloaded. Try again.",
    );
    expect(frames()).toEqual([]);
    expect(screen.getByRole("heading", { name: "November pay" })).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "Download payslip.pdf" }),
    );
    await waitFor(() => expect(said).toHaveTextContent(started));
    expect(fetching).toHaveBeenCalledTimes(2);
  });

  it.each<[string, () => Promise<Response>, string]>([
    [
      "the Transfer is over",
      async () => Response.json({ ok: false, failure: "unavailable" }),
      "This Transfer is no longer available.",
    ],
    [
      "their access has ended",
      async () => Response.json({ ok: false, failure: "notPermitted" }),
      "You no longer have access to this file.",
    ],
    [
      "their access to all of Files has",
      async () => new Response(null, { status: 403 }),
      "You no longer have access to this file.",
    ],
    [
      "they're signed out",
      // As a browser gives a redirect that isn't followed.
      async () => ({ type: "opaqueredirect", status: 0 }) as Response,
      "Your session has ended. Sign in again to download this.",
    ],
    [
      "the Download couldn't be kept",
      async () => new Response(null, { status: 500 }),
      "The file couldn’t be downloaded. Try again.",
    ],
    [
      "Files can't be reached",
      () => Promise.reject(new TypeError("Failed to fetch")),
      "The file couldn’t be downloaded. Try again.",
    ],
  ])("says so when %s, and opens nothing", async (_, answers, message) => {
    const fetching = serve(answers);
    const said = await pressed();

    await waitFor(() => expect(said).toHaveTextContent(message));
    expect(frames()).toEqual([]);
    expect(fetching.mock.calls[0]![1].redirect).toBe("manual");
  });

  it("says it of the file that was pressed alone", async () => {
    serve();
    const said = await pressed("hours.csv");

    await waitFor(() => expect(said).toHaveTextContent(started));
    expect(
      screen.getAllByRole("status").filter(({ textContent }) => textContent),
    ).toEqual([said]);
  });

  it("shows an Administrator in no team who downloaded it, from where, with nothing to download", async () => {
    renderAt(`/transfers/${id}`, {
      db,
      storage,
      grants: administratorGrants(),
    });

    const downloads = await screen.findByRole("region", { name: "Downloads" });
    expect(downloads).toHaveTextContent("olivia@example.com · UK Payroll Team");
    expect(downloads).toHaveTextContent("2001:db8::7 · Firefox/150");
    expect(screen.queryByRole("button", { name: /^Download/ })).toBeNull();
  });

  it("says that a file is Collected, and when first, once its receiver has downloaded it", async () => {
    const sent = await available(db, storage);
    const [fileId] = Object.values(sent.files);
    const row = async () =>
      (await screen.findByText("payslip.pdf")).closest("li")!;
    renderAt(`/transfers/${sent.id}`, { db, storage });
    expect(await row()).toHaveTextContent("Not collected");
    expect(screen.getByText("No downloads yet.")).toBeVisible();

    await act(async () => {
      await db
        .insertInto("downloads")
        .values({
          id: "01KX0000000000000000000000",
          fileId: fileId!,
          at: new Date("2026-12-27T10:05:00Z"),
          side: "counterparty",
          userId: "auth0|oliver",
          userName: "Oliver Bennett",
          userEmail: "oliver@example.com",
        })
        .execute();
    });
    cleanup();
    renderAt(`/transfers/${sent.id}`, { db, storage });

    expect(await row()).toHaveTextContent("Collected 27 Dec 2026, 10:05");
    expect(screen.getByText("Collected")).toBeVisible();
  });
});
