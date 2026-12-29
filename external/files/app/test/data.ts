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

export const testUser = {
  id: "auth0|olivia",
  name: "Olivia Marsh",
  email: "olivia@example.com",
};

export const teamId = (name: string) =>
  seededOperationsTeams.find((team) => team.name === name)!.id;

export const legalEntityId = (name: string) =>
  seededLegalEntities.find(({ legalName }) => legalName === name)!.id;

export const memberGrants = (...teams: string[]): Grants =>
  Object.fromEntries(
    teams.map((name) => [
      `operations_team:${teamId(name)}`,
      ["can_view", "can_exchange_files", "can_recall_files"],
    ]),
  );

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

export interface FilesDataOptions {
  user?: typeof testUser;
  grants?: Grants;
  unavailable?: boolean;
  asker?: Asker;
  checks?: Checks;
  stored?: Pick<StoredFiles, "delete">;
  openers?: Record<string, string[]>;
  /**
   * The database as `files_erasure`, for a test that erases. Unless given,
   * it's `db`, whose role Postgres refuses to let change History.
   */
  erasure?: Kysely<DB>;
  publisher?: Publisher<FilesEvent>;
}

const noChecks: Checks = { schedule: async () => {} };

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

export const oliver = {
  legalEntityId: legalEntityId("Acme Construction Ltd"),
  counterparty: {
    type: "worker",
    id: seededWorkers.find(({ name }) => name === "Oliver Bennett")!.id,
  },
} satisfies Recipient;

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

export const ownGrants = (...names: string[]): Grants =>
  Object.fromEntries(
    names
      .map(counterparty)
      .map(({ type, id }) => [
        `${type}:${id}`,
        ["can_view", "can_exchange_files"],
      ]),
  );

export const person = (name: string): typeof testUser => ({
  id: `auth0|${name.toLowerCase()}`,
  name,
  email: `${name.toLowerCase()}@outside.example`,
});

export async function asked(
  files: FilesData,
  request: AskRequest,
): Promise<string> {
  const result = await files.askForFiles(request);
  if (!result.ok) throw new Error(`Not asked: ${result.failure}`);
  return result.value;
}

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

export async function sendRequest(
  files: FilesData,
  {
    recipient = oliver,
    title = "November payslip",
    message = "",
    holding = { "payslip.pdf": "payslip" },
    contents = {},
  }: {
    recipient?: Ends;
    title?: string;
    message?: string;
    holding?: Record<string, FileKind>;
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

export async function sent(
  files: FilesData,
  parts?: Parameters<typeof sendRequest>[1],
): Promise<string> {
  const result = await files.send(await sendRequest(files, parts));
  if (!result.ok) throw new Error(`Not sent: ${result.failure}`);
  return result.value;
}
