// `AccessSubscriber`'s Lambda handler: makes each Worker's and Account's Owner a User in
// the stage's Auth0 tenant (ADR 0017). Access has no database, so it
// receives through `@poc/events`' database-less handler.
import { Resource } from "sst";

import { ownersHandler, type OwnerTenant } from "./app/lib/owners.server";

export const handler = ownersHandler({
  management: () => Resource.AccessManagement,
  tenant: ownerTenant,
});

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
