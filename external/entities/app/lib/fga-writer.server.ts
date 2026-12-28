import { fgaWriterLink } from "@poc/fga";
import { fgaWriter } from "@poc/fga/server";
import { Resource } from "sst";

/**
 * Where Entities writes its members' tuples (ADR 0109): the platform's FGA
 * store, as Entities' own `entities-writer` client, from the linked
 * `EntitiesFgaWriter` (`infra/fga.ts`). One writer for the process, shared
 * by its writes, its subscriber, its sweep and its migrator. It reads the
 * link when it first writes. It can't ask FGA anything: that's
 * `fga.server.ts`'s client.
 */
export const entitiesWriter = fgaWriter(() =>
  fgaWriterLink(Resource, "EntitiesFgaWriter"),
);
