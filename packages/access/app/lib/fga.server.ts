import {
  fgaReader,
  fgaReaderLink,
  FgaUnavailable,
  fgaWriterLink,
} from "@poc/fga";
import { nextFga } from "@poc/fga/next.server";
import { Resource } from "sst";

import { fgaTupleClient, type TupleClient } from "./tuples.server";

const reader = fgaReaderLink(Resource);

/**
 * Access's FGA (ADR 0036), through its `Fga` link: `fga.asker(email)` asks
 * as the request's User. Without the link, on a stage without FGA, every
 * question throws `FgaUnavailable`.
 */
export const fga = nextFga(reader && fgaReader(reader));

/** The `FgaWriter` link, absent on a stage without FGA. */
const writer = fgaWriterLink(Resource);

let client: TupleClient | undefined;

/**
 * Access's tuples, for the Permissions tab: Reads as the reader (`Fga`),
 * which may read, and Writes as the writer (`FgaWriter`), which may only
 * write (ADR 0034). Each retries once at most: a page waits on it. Throws
 * `FgaUnavailable` on a stage without FGA.
 */
export function tuples(): TupleClient {
  if (client) return client;
  if (!reader || !writer) {
    throw new FgaUnavailable("Access isn't linked to FGA.");
  }
  client = fgaTupleClient({ reader, writer }, { maxRetry: 1 });
  return client;
}
