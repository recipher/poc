import { fgaWriterLink } from "@poc/fga";
import { fgaWriter } from "@poc/fga/server";
import { Resource } from "sst";

/**
 * Where Account writes its Accounts' tuples (ADR 0034): the stage's FGA
 * store, as the `writer` client, from the linked `FgaWriter`. One writer for
 * the process, shared by its writes, its subscriber, its sweep and its
 * migrator. It reads the link when it first writes, so a server without it
 * still serves; its writes' tuples wait in the tuple outbox.
 */
export const accountWriter = fgaWriter(() => fgaWriterLink(Resource));
