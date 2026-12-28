// Files' data seam for tests: `createFilesData` over a test database and
// bucket, as a User FGA grants `grants`.
import type { FilesEvent } from "@poc/events";
import { memoryPublisher, type Publisher } from "@poc/events/server";
import { type Asker, FgaUnavailable, type UserLister } from "@poc/fga";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import type { Kysely } from "kysely";

import {
  seededAccounts,
  seededLegalEntities,
  seededOperationsTeams,
  seededPayrollProviders,
  seededWorkers,
} from "../../db/seeded-copies.ts";
import type { DB } from "../../db/types.ts";
import type { Checks } from "../data/checks.server.ts";
import { createFilesData, type FilesData } from "../data/files.server.ts";
import { type StoredFiles, storedFiles } from "../data/stored-files.server.ts";
import type { FileKind } from "../lib/file-kinds.ts";
import type { AskRequest } from "../lib/file-requests.ts";
import type { Ends, Recipient, SendRequest } from "../lib/sending.ts";
import type { CounterpartyRef } from "../lib/transfers.ts";
import { madeUp } from "./made-up.ts";
import { declared, put, type TestStorage } from "./storage.ts";

/** The User a test's data reads and writes as. */
export const testUser = {
  id: "auth0|olivia",
  name: "Olivia Marsh",
  email: "olivia@example.com",
};

/** The seeded Operations team `name`'s id. */
export const teamId = (name: string) =>
  seededOperationsTeams.find((team) => team.name === name)!.id;

/** The seeded Legal Entity `name`'s id. */
export const legalEntityId = (name: string) =>
  seededLegalEntities.find(({ legalName }) => legalName === name)!.id;

/** What FGA grants a member of each of the seeded Operations `teams`. */
export const memberGrants = (...teams: string[]): Grants =>
  Object.fromEntries(
    teams.map((name) => [
      `operations_team:${teamId(name)}`,
      ["can_view", "can_exchange_files", "can_recall_files"],
    ]),
  );

/**
 * An Administrator's grants, who is a member of the seeded Operations
 * `teams` too, if any.
 */
export function administratorIn(...teams: string[]): Grants {
  const member = memberGrants(...teams);
  return new Proxy(administratorGrants(), {
    get: (grants, object) =>
      typeof object === "string" && object in member
        ? member[object]
        : Reflect.get(grants, object),
    // What FGA lists that they hold: only what a member does.
    ownKeys: () => Object.keys(member),
    getOwnPropertyDescriptor: (_grants, object) =>
      Reflect.getOwnPropertyDescriptor(member, object),
  });
}

/**
 * A lister that answers from `openers`, each object's emails, and otherwise
 * that a seeded Worker or Account's own people can open its files, and one
 * member of anything else.
 */
export function fakeLister(
  openers: Record<string, string[]> = {},
  { unavailable = false }: { unavailable?: boolean } = {},
): UserLister {
  const seeded = Object.fromEntries([
    ...seededWorkers.map(({ id, email }) => [`worker:${id}`, [email]]),
    ...seededAccounts.map(({ id, ownerEmail, memberEmails }) => [
      `account:${id}`,
      [ownerEmail, ...memberEmails],
    ]),
  ]) as Record<string, string[]>;
  return {
    async usersOf(object, relation) {
      if (unavailable) throw new FgaUnavailable("unavailable (fakeLister)");
      if (relation !== "can_exchange_files") return [];
      return openers[object] ?? seeded[object] ?? ["pat@provider.example"];
    },
  };
}

/** What `filesDataOf` takes. */
export interface FilesDataOptions {
  user?: typeof testUser;
  /** A member of the UK Payroll Team's unless given. */
  grants?: Grants;
  /** Whether FGA doesn't answer. */
  unavailable?: boolean;
  asker?: Asker;
  checks?: Checks;
  /** What deletes its files: its bucket's unless given. */
  stored?: Pick<StoredFiles, "delete">;
  /** Who can exchange each Counterparty's files, by its FGA object. */
  openers?: Record<string, string[]>;
  /**
   * The database as `files_erasure`, for a test that erases. Unless given,
   * it's `db`, whose role Postgres refuses to let change History.
   */
  erasure?: Kysely<DB>;
  /** Where its writes' Events go: nowhere to be seen unless given. */
  publisher?: Publisher<FilesEvent>;
}

/** Checks nothing: a Transfer sent with it stays Checking. */
const noChecks: Checks = { schedule: async () => {} };

/** Files' data over `db` and `storage`, for a User. */
export function filesDataOf(
  db: Kysely<DB>,
  storage: TestStorage,
  {
    user = testUser,
    grants = memberGrants("UK Payroll Team"),
    unavailable = false,
    asker = fakeAsker(grants, { unavailable }),
    openers,
    checks = noChecks,
    stored = storedFiles(storage.link),
    erasure = db,
    publisher = memoryPublisher<FilesEvent>(),
  }: FilesDataOptions = {},
) {
  return createFilesData(db, {
    user,
    asker,
    lister: fakeLister(openers, { unavailable }),
    storage,
    stored,
    checks,
    erasureDb: () => erasure,
    publisher,
  });
}

/** Oliver Bennett, about the Legal Entity that employs him: the UK team's. */
export const oliver = {
  legalEntityId: legalEntityId("Acme Construction Ltd"),
  counterparty: {
    type: "worker",
    id: seededWorkers.find(({ name }) => name === "Oliver Bennett")!.id,
  },
} satisfies Recipient;

/** The seeded Worker, Account or Payroll provider `name`, as a Transfer's side. */
export function counterparty(name: string): CounterpartyRef {
  const found = (
    [
      ["worker", seededWorkers],
      ["account", seededAccounts],
      ["payroll_provider", seededPayrollProviders],
    ] as const
  ).flatMap(([type, records]) =>
    records
      .filter((record) => record.name === name)
      .map(({ id }) => ({ type, id })),
  )[0];
  if (!found) throw new Error(`Files' seed has no ${name}`);
  return found;
}

/** What FGA grants one of each of the seeded Counterparties' own people. */
export const ownGrants = (...names: string[]): Grants =>
  Object.fromEntries(
    names
      .map(counterparty)
      .map(({ type, id }) => [
        `${type}:${id}`,
        ["can_view", "can_exchange_files"],
      ]),
  );

/** A User called `name`, for a test's outsiders. */
export const person = (name: string): typeof testUser => ({
  id: `auth0|${name.toLowerCase()}`,
  name,
  email: `${name.toLowerCase()}@outside.example`,
});

/** Makes the File request `request` asks for: its id. */
export async function asked(
  files: FilesData,
  request: AskRequest,
): Promise<string> {
  const result = await files.askForFiles(request);
  if (!result.ok) throw new Error(`Not asked: ${result.failure}`);
  return result.value;
}

/** Uploads a made-up file named `name` for `ends`: its receipt. */
export async function upload(
  files: FilesData,
  name: string,
  ends: Ends = oliver,
  contents: string | Uint8Array<ArrayBuffer> = madeUp(name),
) {
  const { size, sha256 } = declared(contents);
  const signed = await files.signUpload({
    ...ends,
    file: { name, size, sha256 },
  });
  if (!signed.ok) throw new Error(`${name} was refused: ${signed.failure}`);
  await put(signed.value, contents);
  return signed.value.receipt;
}

/** What a test sends, each part as given: one payslip to Oliver by default. */
export async function sendRequest(
  files: FilesData,
  {
    recipient = oliver,
    title = "November payslip",
    message = "",
    holding = { "payslip.pdf": "payslip" },
    contents = {},
  }: {
    /** Whom it's to, or, `from` a Counterparty, whom it's from. */
    recipient?: Ends;
    title?: string;
    message?: string;
    /** Each file's kind, by its name. */
    holding?: Record<string, FileKind>;
    /** What some of them hold, by name: the rest are made up. */
    contents?: Record<string, Uint8Array<ArrayBuffer>>;
  } = {},
): Promise<SendRequest> {
  return {
    ...recipient,
    title,
    message,
    files: await Promise.all(
      Object.entries(holding).map(async ([name, kind]) => ({
        name,
        kind,
        receipt: await upload(files, name, recipient, contents[name]),
      })),
    ),
  };
}

/** Uploads and sends a Transfer, as `sendRequest` says: its id. */
export async function sent(
  files: FilesData,
  parts?: Parameters<typeof sendRequest>[1],
): Promise<string> {
  const result = await files.send(await sendRequest(files, parts));
  if (!result.ok) throw new Error(`Not sent: ${result.failure}`);
  return result.value;
}
