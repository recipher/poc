/**
 * A User's Permissions, from FGA's tuples (ADR 0033): whether they're an
 * Administrator, what they own, and their Operations teams. And making them one, or removing them,
 * which Access alone writes (ADR 0034). All read with higher consistency,
 * so a change just made shows.
 */

import {
  administratorTuple,
  FgaUnavailable,
  higherConsistency,
  ignoreConflicts,
  platform,
  readEveryTuple,
  type TupleReadClient,
  type TupleWriteClient,
  userObject,
} from "@poc/fga";

import type { Permissions } from "./users";

export type Held = Omit<Permissions, "canManageAdministrators">;

async function againstFga<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof FgaUnavailable) throw error;
    // Not passed on as `cause`: the SDK's errors hold the request, emails
    // and all.
    throw new FgaUnavailable("FGA refused or didn't answer.");
  }
}

async function recordsOf(
  reader: TupleReadClient,
  email: string,
  relation: "owner" | "member",
  type: string,
) {
  const tuples = await readEveryTuple(reader, {
    user: userObject(email),
    relation,
    object: `${type}:`,
  });
  return tuples.map(({ object }) => object.slice(type.length + 1));
}

export function readHeld(
  reader: TupleReadClient,
  email: string,
): Promise<Held> {
  return againstFga(async () => {
    const [{ tuples }, workers, accounts, operationsTeams] = await Promise.all([
      reader.read(administratorTuple(email), higherConsistency),
      recordsOf(reader, email, "owner", "worker"),
      recordsOf(reader, email, "owner", "account"),
      recordsOf(reader, email, "member", "operations_team"),
    ]);
    return {
      administrator: tuples.length > 0,
      owns: { workers, accounts },
      operationsTeams,
    };
  });
}

export function readAdministrators(reader: TupleReadClient): Promise<string[]> {
  return againstFga(async () => {
    const tuples = await readEveryTuple(reader, {
      relation: "administrator",
      object: platform,
    });
    return tuples.map(({ user }) => user.slice(userPrefix.length));
  });
}

const userPrefix = "user:";

export function setAdministrator(
  writer: TupleWriteClient,
  email: string,
  on: boolean,
): Promise<unknown> {
  const tuple = administratorTuple(email);
  return againstFga(() =>
    writer.write(
      on ? { writes: [tuple] } : { deletes: [tuple] },
      ignoreConflicts,
    ),
  );
}
