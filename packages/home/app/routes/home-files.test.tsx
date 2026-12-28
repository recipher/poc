// What Files adds to everyone's Home, and the Home of someone with only it.
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { accounts as seededAccounts } from "@poc/account/seed";
import type { Grants } from "@poc/fga/testing";
import type { FilesSummary } from "@poc/tools/files-home";
import { workers } from "@poc/worker/seed";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { archivedAccount } from "../../db/seeded-local-copies";
import type { AppAnswer } from "../lib/app-answer";
import type { askApp } from "../lib/ask-app.server";
import { deferred } from "../test/deferred";
import { everythingInFiles, nothingInFiles } from "../test/files-answer";
import { allOf, ownerOf, workerIs } from "../test/fga";
import { type RenderOptions, renderSectionsHome } from "../test/render-home";
import { seededOn } from "../test/seeded";
import { workerBody } from "../test/time-answer";

const nudges = vi.hoisted(() => ({
  useNudges: vi.fn(),
  revalidatingForNudge: vi.fn(() => false),
}));
vi.mock("@poc/nudge/react-router", () => nudges);

/** What Files says: its JSON, or what became of asking it. */
type Reply = { body: unknown } | AppAnswer<never>;
const files = vi.hoisted(() => ({
  reply: undefined as unknown as () => Promise<Reply> | Reply,
  /** The Account each request was for. */
  asked: [] as (string | undefined)[],
}));
const time = vi.hoisted(() => ({ body: undefined as unknown }));
// How an App is asked is `askApp`'s own test's. This reads the JSON as it does.
vi.mock("../lib/ask-app.server.ts", () => ({
  askApp: (async (_context, app, read, { query } = {}) => {
    if (app !== "files" && time.body === undefined) return { kind: "absent" };
    if (app === "files") files.asked.push(query?.account);
    const reply = app === "files" ? await files.reply() : { body: time.body };
    if (!("body" in reply)) return reply;
    const data = read(reply.body);
    return data === undefined ? { kind: "failed" } : { kind: "data", data };
  }) satisfies typeof askApp,
}));

let db: Awaited<ReturnType<typeof seededOn>>;
beforeEach(async () => {
  files.asked.length = 0;
  time.body = undefined;
  nudges.revalidatingForNudge.mockReturnValue(false);
  vi.useFakeTimers({
    now: new Date("2027-06-10T12:00:00Z"),
    toFake: ["Date"],
  });
  db = await seededOn("2027-06-10");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const accountId = (name: string) =>
  seededAccounts.find((each) => each.name === name)!.id;
const acme = accountId("Acme Construction");
const brightside = accountId("Brightside Homes");
const worker = workerIs(
  workers.find(({ name }) => name === "Sanne Visser")!.id,
);
/** Whom FGA says may use Files. */
const filesUser: Grants = { "app:files": ["can_view"] };
const administrator: Grants = { "platform:poc": ["administrator"] };

const says = (body: FilesSummary) => {
  files.reply = () => ({ body });
};
const renderHome = (grants: Grants, options?: RenderOptions) =>
  renderSectionsHome(db, grants, options);
/**
 * Once whatever the Apps have answered is on the page, for what shouldn't be:
 * React may hold an answer back for 300 ms.
 */
const settled = () =>
  act(() => new Promise((resolve) => setTimeout(resolve, 350)));

const lines = () => {
  const strip = screen.queryByRole("region", { name: /^Needs attention/ });
  return strip
    ? within(strip)
        .getAllByRole("listitem")
        .map((row) => row.textContent)
    : [];
};
const showsLines = (expected: string[]) =>
  waitFor(() => expect(lines()).toEqual(expected));
const linked = (name: string) =>
  screen.getByRole("link", { name }).getAttribute("href");
const shell = (path: string) => `https://shell.example${path}`;

const allLines = [
  "Confirm you deleted your copies (2)",
  "1 possible mistake in Files",
  "3 files to download",
  "2 File requests to answer (1 overdue)",
  "5 things to do in Files",
];

describe("what waits in Files", () => {
  it("is a line for each kind, the critical ones first, each opening Files", async () => {
    says(everythingInFiles);
    time.body = { worker: workerBody };
    await renderHome(allOf(worker, filesUser));

    await showsLines([
      ...allLines,
      "3 Missing days on your Timesheet",
      "Your Absence has no end date yet",
      "1 Carry-over of yours expires soon",
      "1 Requirement you haven’t booked yet",
    ]);
    expect(allLines.map(linked)).toEqual([
      shell("/files/your-files"),
      shell("/files"),
      shell("/files/your-files"),
      shell("/files/your-files"),
      shell("/files"),
    ]);
  });

  it("opens our staff's own copies to delete at their To do", async () => {
    says({ staff: { possibleMistakes: 0, toDo: 1, copiesToDelete: 1 } });
    await renderHome(allOf(worker, filesUser));

    await showsLines([
      "Confirm you deleted your copies (1)",
      "1 thing to do in Files",
    ]);
    expect(linked("Confirm you deleted your copies (1)")).toBe(shell("/files"));
  });

  it("shows an Administrator theirs among the business's", async () => {
    says({ staff: { possibleMistakes: 2, toDo: 1, copiesToDelete: 0 } });
    await renderHome(administrator);

    expect(files.asked).toEqual([undefined]);
    await showsLines([
      "3 Overdue Pay runs",
      "2 Blocked Pay runs",
      "2 possible mistakes in Files",
      "2 Misassigned Workers",
      "1 thing to do in Files",
    ]);
  });

  it.each<[string, Grants]>([
    ["a Worker", worker],
    ["a User with nothing", {}],
  ])("isn't asked for %s who may not use Files", async (_, grants) => {
    says(everythingInFiles);
    await renderHome(grants);

    expect(files.asked).toEqual([]);
    expect(lines()).toEqual([]);
  });

  it.each<[string, Reply]>([
    ["fails", { kind: "failed" }],
    ["is under Maintenance", { kind: "maintenance", message: "Back soon" }],
    ["can't be asked", { kind: "absent" }],
    ["answers what Home can't read", { body: { staff: { toDo: "many" } } }],
  ])(
    "is all that's missing, without a word, when Files %s",
    async (_, reply) => {
      files.reply = () => reply;
      time.body = { worker: workerBody };
      await renderHome(allOf(worker, filesUser));

      await waitFor(() => expect(lines()).toHaveLength(4));
      await settled();
      expect(lines()).toHaveLength(4);
      expect(screen.getByText("Sanne Visser")).toBeInTheDocument();
      expect(screen.queryByText(/Files/)).not.toBeInTheDocument();
      expect(screen.queryByText("Back soon")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Try again" }),
      ).not.toBeInTheDocument();
    },
  );
});

describe("one Account chosen", () => {
  const owner = allOf(ownerOf(acme, brightside), filesUser);

  it.each<[string, Grants, string, string | undefined]>([
    ["none is", owner, "", undefined],
    ["one is", owner, `?account=${acme}`, acme],
    ["it isn't theirs", owner, "?account=nonsense", undefined],
    // Nobody chose: what waits for the Archived one still counts.
    [
      "their only other is Archived",
      allOf(ownerOf(acme, archivedAccount.id), filesUser),
      "",
      undefined,
    ],
  ])(
    "narrows what Files is asked when %s",
    async (_, grants, search, account) => {
      says(nothingInFiles);
      await renderHome(grants, { search });

      expect(files.asked).toEqual([account]);
    },
  );

  it("never shows one Account's lines under another's name", async () => {
    says(everythingInFiles);
    const { router } = await renderHome(owner);
    await waitFor(() =>
      expect(lines()).toEqual(expect.arrayContaining(allLines)),
    );
    const narrowed = deferred<Reply>();
    files.reply = () => narrowed.promise;

    await act(() => router.navigate(`/?account=${acme}`));
    expect(screen.queryByText("3 files to download")).toBeNull();

    narrowed.resolve({
      body: {
        counterparty: { ...nothingInFiles.counterparty, filesToDownload: 1 },
      },
    });
    expect(await screen.findByText("1 file to download")).toBeInTheDocument();
  });

  it("asks again when a Nudge changes which it is, and not for any other", async () => {
    says(everythingInFiles);
    const { router } = await renderHome(owner, {
      search: `?account=${acme}`,
    });
    const nudge = async () => {
      nudges.revalidatingForNudge.mockReturnValueOnce(true);
      await act(() => router.revalidate());
    };
    await screen.findByText("3 files to download");
    await nudge();
    expect(files.asked).toEqual([acme]);

    await db
      .updateTable("accountCopies")
      .set({ archived: true })
      .where("id", "=", acme)
      .execute();
    await nudge();

    await waitFor(() => expect(files.asked).toEqual([acme, undefined]));
  });
});

describe("the Home of someone with only Files", () => {
  const noAccess = /You don’t have access/;

  it("shows what's waiting there", async () => {
    says({
      counterparty: { ...nothingInFiles.counterparty, filesToDownload: 1 },
    });
    await renderHome(filesUser);

    expect(screen.getByText("Hello, Lucy Fraser.")).toBeInTheDocument();
    await showsLines(["1 file to download"]);
    expect(screen.queryByText(noAccess)).toBeNull();
  });

  it("says when nothing is, with a link to Files", async () => {
    says(nothingInFiles);
    await renderHome(filesUser);

    expect(
      await screen.findByText("Nothing is waiting for you in Files."),
    ).toBeInTheDocument();
    expect(linked("Open Files")).toBe(shell("/files"));
    expect(screen.queryByText(noAccess)).toBeNull();
  });

  it("says neither until Files answers", async () => {
    const answer = deferred<Reply>();
    files.reply = () => answer.promise;
    await renderHome(filesUser);
    await settled();

    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByText(/Nothing is waiting/)).toBeNull();

    answer.resolve({ body: nothingInFiles });
    expect(await screen.findByText(/Nothing is waiting/)).toBeInTheDocument();
    expect(screen.queryByText("Loading…")).toBeNull();
  });

  it("says that Files couldn't be reached, and shows what's waiting on a retry", async () => {
    files.reply = () => ({ kind: "failed" });
    await renderHome(filesUser);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Home couldn’t check what’s waiting for you in Files.",
    );
    expect(screen.queryByText(/Nothing is waiting/)).toBeNull();
    expect(screen.queryByText(noAccess)).toBeNull();

    says({
      counterparty: { ...nothingInFiles.counterparty, filesToDownload: 1 },
    });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("1 file to download")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says that Files is under Maintenance, with what the operator did and no retry", async () => {
    files.reply = () => ({ kind: "maintenance", message: "Back soon" });
    await renderHome(filesUser);

    expect(
      await screen.findByText("Files is under maintenance"),
    ).toBeInTheDocument();
    expect(screen.getByText("Back soon")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("never says that nothing is waiting when Files can't be asked", async () => {
    files.reply = () => ({ kind: "absent" });
    await renderHome(filesUser);

    expect(
      await screen.findByText(
        "Home can’t show what’s waiting for you in Files yet.",
      ),
    ).toBeInTheDocument();
    expect(linked("Open Files")).toBe(shell("/files"));
    expect(screen.queryByText(/Nothing is waiting/)).toBeNull();
    expect(screen.queryByText(noAccess)).toBeNull();
  });
});
