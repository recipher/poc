// `AccessSubscriber`'s Lambda handler: makes each Worker's and Account's Owner a User in
// the stage's Auth0 tenant (ADR 0017), and moves an Administrator to their
// new email on `Email changed` (ADR 0034). Access has no database, so it
// receives through `@poc/events`' database-less handler.
import type { FgaLink } from "@poc/fga";
import { Resource } from "sst";

import { fgaTupleClient, type TupleClient } from "./app/lib/tuples.server.ts";
import type { OwnerTenant } from "./app/lib/owners.server.ts";
import { accessSubscriberHandler } from "./app/lib/subscriber.server.ts";

export const handler = accessSubscriberHandler({
  management: () => Resource.AccessManagement,
  tenant: ownerTenant,
  fga: fgaTuples,
});

/**
 * Access's tuples for `Email changed`: Reads as the reader (`Fga`), which
 * may read, and Writes as the writer (`FgaWriter`), which may only write
 * and delete tuples, as the Permissions tab's `tuples()` does.
 */
function fgaTuples(): TupleClient {
  const { reader, writer } = fgaLinks();
  const read = fgaTupleClient(reader);
  const write = fgaTupleClient(writer);
  return {
    read: (tuple, options) => read.read(tuple, options),
    write: (body, options) => write.write(body, options),
  };
}

/**
 * The stage's tenant, from the environment `infra/access.ts` sets:
 * `OWNER_TENANT` is `dev` on every stage that shares the dev tenant, which
 * also links `OwnerDefaultPassword`, and `qa` on `qa`, which also sets
 * `OWNER_EMAIL_CLIENT_ID`, Access's sign-in client, to request Change
 * Password emails as. Anything else is a mistake in `infra/`, so it throws.
 */
function ownerTenant(): OwnerTenant {
  const kind = process.env.OWNER_TENANT;
  switch (kind) {
    case "dev":
      return {
        kind,
        defaultPassword: ownerDefaultPassword(),
      };
    case "qa": {
      const clientId = process.env.OWNER_EMAIL_CLIENT_ID;
      if (!clientId) throw new Error("OWNER_EMAIL_CLIENT_ID isn't set");
      return { kind, clientId };
    }
    default:
      throw new Error(`OWNER_TENANT is "${kind}", not "dev" or "qa"`);
  }
}

/**
 * The `OwnerDefaultPassword` secret, linked only on stages that share the
 * dev tenant, so `qa`'s generated `Resource` type lacks it.
 */
function ownerDefaultPassword() {
  const links = Resource as object as {
    OwnerDefaultPassword?: { value: string };
  };
  if (!links.OwnerDefaultPassword) {
    throw new Error("OwnerDefaultPassword isn't linked");
  }
  return links.OwnerDefaultPassword.value;
}

/**
 * The `Fga` and `FgaWriter` links, absent on a stage without FGA, whose
 * generated `Resource` type lacks them. Email changes are offered only on
 * stages with their own tenant, which have FGA (ADR 0031), so an `Email
 * changed` without them throws, and lands in `AccessFailedEvents`.
 */
function fgaLinks() {
  const links = Resource as object as { Fga?: FgaLink; FgaWriter?: FgaLink };
  if (!links.Fga) throw new Error("Fga isn't linked");
  if (!links.FgaWriter) throw new Error("FgaWriter isn't linked");
  return { reader: links.Fga, writer: links.FgaWriter };
}
