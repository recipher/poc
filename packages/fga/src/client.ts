// The `@openfga/sdk` clients the Apps ask and write through, built from the
// `Fga` and `FgaWriter` links (ADRs 0034, 0039). The two links have the
// same shape but different credentials: Auth0 FGA's `reader` client may
// read and query, its `writer` client only write and delete tuples. So each
// link is branded by the resource it's read from, and each makes only its
// own client: a read through the writer, or a write through the reader,
// fails `tsc`, not `qa`.

import { CredentialsMethod, OpenFgaClient } from "@openfga/sdk";

import { localListObjectsCap } from "./lists.ts";

/**
 * A link's properties: where the store is, the model the server was built
 * with, and a client's credentials. The local OpenFGA has no credentials,
 * so under `sst dev` there are none.
 */
export interface FgaLink {
  apiUrl: string;
  storeId: string;
  modelId: string;
  /** Auth0 FGA's client credentials, on `qa` and production. */
  credentials?: {
    /** The token issuer, e.g. `auth.fga.dev`. */
    issuer: string;
    clientId: string;
    clientSecret: string;
  };
}

/**
 * The links' names, as `infra/fga.ts` declares them and SST's `Resource`
 * holds them: the reader's, the writer's and the deploy client's.
 */
export const fgaLinkNames = {
  reader: "Fga",
  writer: "FgaWriter",
  deploy: "FgaDeploy",
} as const;

declare const role: unique symbol;

/** The `Fga` link, with the `reader` client's credentials: read and query. */
export type FgaReaderLink = FgaLink & { readonly [role]: "reader" };

/** The `FgaWriter` link, with the `writer` client's: write and delete tuples. */
export type FgaWriterLink = FgaLink & { readonly [role]: "writer" };

/**
 * The reader's link from `resource` (SST's `Resource`), or undefined on a
 * stage without FGA. An External App's has a name of its own ending in
 * `Fga`, as `HolidaysFga`; never `FgaWriter`.
 */
export function fgaReaderLink(
  resource: object,
  name: typeof fgaLinkNames.reader | `${string}Fga` = fgaLinkNames.reader,
): FgaReaderLink | undefined {
  return linked(resource, name) as FgaReaderLink | undefined;
}

/**
 * The writer's link from `resource`, or undefined without it. An External
 * App's that writes its own records' tuples has a name of its own ending in
 * `FgaWriter`, as `EntitiesFgaWriter` (ADR 0109).
 */
export function fgaWriterLink(
  resource: object,
  name: typeof fgaLinkNames.writer | `${string}FgaWriter` = fgaLinkNames.writer,
): FgaWriterLink | undefined {
  return linked(resource, name) as FgaWriterLink | undefined;
}

/**
 * Both links to a store that takes no credentials, so either client may
 * read and write it: the local OpenFGA's (ADR 0038). Not for a link with
 * credentials, whose client may do one or the other.
 */
export function uncredentialedLinks(link: Omit<FgaLink, "credentials">): {
  reader: FgaReaderLink;
  writer: FgaWriterLink;
} {
  const { apiUrl, storeId, modelId } = link;
  const bare = { apiUrl, storeId, modelId };
  return {
    reader: bare as FgaReaderLink,
    writer: bare as FgaWriterLink,
  };
}

// SST's `Resource` throws on a name it lacks, so ask first.
function linked(resource: object, name: string): FgaLink | undefined {
  return name in resource
    ? (resource as Record<string, FgaLink>)[name]
    : undefined;
}

/**
 * What the reader may do: check, list objects and Users, and read; and the
 * most objects its store's ListObjects answers with.
 */
export type FgaReader = Pick<
  OpenFgaClient,
  "check" | "batchCheck" | "listObjects" | "listUsers" | "read"
> & { readonly listObjectsCap: number };

/** Auth0 FGA's ListObjects cap: the most objects it answers with. */
export const auth0ListObjectsCap = 10_000;

/** What the writer may do: write and delete tuples. */
export type FgaWriteClient = Pick<
  OpenFgaClient,
  "write" | "writeTuples" | "deleteTuples"
>;

/** How a client retries on its own. */
export interface ClientOptions {
  /** How many times the SDK retries a request itself: none unless told. */
  maxRetry?: number;
}

/**
 * The reader's client for `link`, pinned to its store and model: only
 * Check, BatchCheck, ListObjects, ListUsers and Read. It doesn't retry unless told
 * `maxRetry`: the asker owns the timeout and the retry. A link with
 * credentials is Auth0 FGA's, its ListObjects capped at 10,000; one without
 * is the local OpenFGA's, at 1000.
 */
export function fgaReader(
  link: FgaReaderLink,
  options: ClientOptions = {},
): FgaReader {
  const client = sdkClient(link, options);
  return {
    check: client.check.bind(client),
    batchCheck: client.batchCheck.bind(client),
    listObjects: client.listObjects.bind(client),
    listUsers: client.listUsers.bind(client),
    read: client.read.bind(client),
    listObjectsCap: link.credentials
      ? auth0ListObjectsCap
      : localListObjectsCap,
  };
}

/**
 * The writer's client for `link`, pinned to its store and model: only
 * Write, and its writes and deletes. It doesn't retry unless told
 * `maxRetry`. The drains write through `fgaWriter` (`@poc/fga/server`),
 * built on it.
 */
export function fgaWriteClient(
  link: FgaWriterLink,
  options: ClientOptions = {},
): FgaWriteClient {
  const client = sdkClient(link, options);
  return {
    write: client.write.bind(client),
    writeTuples: client.writeTuples.bind(client),
    deleteTuples: client.deleteTuples.bind(client),
  };
}

function sdkClient(link: FgaLink, { maxRetry = 0 }: ClientOptions) {
  const { apiUrl, storeId, modelId, credentials } = link;
  return new OpenFgaClient({
    apiUrl,
    storeId,
    authorizationModelId: modelId,
    retryParams: { maxRetry },
    credentials: clientCredentials(apiUrl, credentials),
  });
}

/**
 * The SDK's client-credentials configuration for Auth0 FGA at `apiUrl`, or
 * undefined for the local OpenFGA, which has none.
 */
export function clientCredentials(
  apiUrl: string,
  credentials: FgaLink["credentials"],
) {
  return (
    credentials && {
      method: CredentialsMethod.ClientCredentials as const,
      config: {
        apiTokenIssuer: credentials.issuer,
        apiAudience: `${apiUrl.replace(/\/$/, "")}/`,
        clientId: credentials.clientId,
        clientSecret: credentials.clientSecret,
      },
    }
  );
}
