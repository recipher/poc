// What every write to a record's members needs, whichever kind of record
// keeps them (ADR 0109).
import { type EntitiesEvent, toEmailKey } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import type { TupleWriter } from "@poc/fga/server";

/** What the writes that change members are given. */
export interface MemberOptions {
  /**
   * Where their tuples are written once they commit, before their Events
   * are published. Without one, they wait in the tuple outbox.
   */
  writer?: TupleWriter;
  /** Our own email domains on this stage (`app/lib/own-domains.server.ts`). */
  ownDomains: readonly string[];
}

/** The same, for the receiver, which writes as System. */
export interface MemberWrites extends MemberOptions {
  publisher: Publisher<EntitiesEvent>;
}

/** Whether `email` is at one of `domains`, each matched whole. */
export function isAtOneOf(email: string, domains: readonly string[]) {
  const key = toEmailKey(email);
  return domains.includes(key.slice(key.lastIndexOf("@") + 1));
}
