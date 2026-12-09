import {
  fgaReader,
  fgaReaderLink,
  FgaUnavailable,
  fgaWriteClient,
  fgaWriterLink,
  type TupleClients,
} from "@poc/fga";
import { nextFga } from "@poc/fga/next.server";
import { Resource } from "sst";

const reader = fgaReaderLink(Resource);

/**
 * Access's FGA (ADR 0036), through its `Fga` link: `fga.asker(email)` asks
 * as the request's User. Without the link, on a stage without FGA, every
 * question throws `FgaUnavailable`.
 */
export const fga = nextFga(reader && fgaReader(reader));

/** The `FgaWriter` link, absent on a stage without FGA. */
const writer = fgaWriterLink(Resource);

let clients: TupleClients | undefined;

/**
 * Access's tuples, for the Permissions tab and the Administrators view:
 * Reads through the reader (`Fga`), which may read, and writes through the
 * writer (`FgaWriter`), which may only write (ADR 0034). A path that only
 * reads takes only `reader`. Each retries once at most: a page waits on
 * it. Throws `FgaUnavailable` on a stage without FGA.
 */
export function tuples(): TupleClients {
  if (clients) return clients;
  if (!reader || !writer) {
    throw new FgaUnavailable("Access isn't linked to FGA.");
  }
  clients = {
    reader: fgaReader(reader, { maxRetry: 1 }),
    writer: fgaWriteClient(writer, { maxRetry: 1 }),
  };
  return clients;
}
