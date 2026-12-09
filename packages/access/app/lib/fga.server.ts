import { fgaClient, type FgaLink, FgaUnavailable } from "@poc/fga";
import { nextFga } from "@poc/fga/next.server";
import { Resource } from "sst";

import { fgaTupleClient, type TupleClient } from "./tuples.server";

/**
 * Access's FGA (ADR 0036), through its `Fga` link: `fga.asker(email)` asks
 * as the request's User. Without the link, on a stage without FGA, every
 * question throws `FgaUnavailable`.
 */
export const fga = nextFga(
  "Fga" in Resource ? fgaClient(Resource.Fga) : undefined,
);

/** The `Fga` and `FgaWriter` links, absent on a stage without FGA. */
const links = Resource as object as { Fga?: FgaLink; FgaWriter?: FgaLink };

let client: TupleClient | undefined;

/**
 * Access's tuples, for the Permissions tab: Reads as the reader (`Fga`),
 * which may read, and Writes as the writer (`FgaWriter`), which may only
 * write (ADR 0034). Each retries once at most: a page waits on it. Throws
 * `FgaUnavailable` on a stage without FGA.
 */
export function tuples(): TupleClient {
  if (client) return client;
  if (!links.Fga || !links.FgaWriter) {
    throw new FgaUnavailable("Access isn't linked to FGA.");
  }
  const reader = fgaTupleClient(links.Fga, { maxRetry: 1 });
  const writer = fgaTupleClient(links.FgaWriter, { maxRetry: 1 });
  client = {
    read: (tuple, options) => reader.read(tuple, options),
    write: (body, options) => writer.write(body, options),
  };
  return client;
}
