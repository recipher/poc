// Who can open a Counterparty's files: whoever holds `can_exchange_files` on
// it now, as FGA says (ADR 0111). Files' Copies and people only name them.
import type { UserLister } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { CounterpartyRef } from "../lib/transfers.ts";

/** Someone who can open a Counterparty's files. */
export interface Opener {
  /** `null` until they use Files, unless they're a Worker (ADR 0117). */
  name: string | null;
  email: string;
  /** What they are to the Counterparty, in words. */
  role: string;
}

/** Everyone who can open `counterparty`'s files, by email. */
export async function whoCanOpen(
  db: Kysely<DB>,
  lister: UserLister,
  { type, id }: CounterpartyRef,
): Promise<Opener[]> {
  const emails = await lister.usersOf(`${type}:${id}`, "can_exchange_files");
  if (emails.length === 0) return [];
  const known = await db
    .selectFrom("workerCopies")
    .select(["email", "name"])
    .where("email", "in", emails)
    .execute();
  const people = await db
    .selectFrom("people")
    .select(["email", "name"])
    .where("email", "in", emails)
    .execute();
  // Their own name for themselves wins.
  const names = new Map(
    [...known, ...people].map(({ email, name }) => [email, name]),
  );
  const owner =
    type === "account"
      ? await db
          .selectFrom("accountCopies")
          .select("ownerEmail")
          .where("id", "=", id)
          .executeTakeFirst()
      : undefined;
  const roleOf = (email: string) => {
    if (type === "worker") return "Worker";
    if (type === "payroll_provider") return "Member";
    return email === owner?.ownerEmail ? "Owner" : "Payroll manager";
  };
  return emails.sort().map((email) => ({
    name: names.get(email) ?? null,
    email,
    role: roleOf(email),
  }));
}
