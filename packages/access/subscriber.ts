// `AccessSubscriber`'s Lambda handler: makes each Worker's and Account's Owner a User in
// the stage's Auth0 tenant (ADR 0017). Access has no database, so it
// receives through `@poc/events`' database-less handler.
import { Resource } from "sst";

import { ownersHandler } from "./app/lib/owners.server";

export const handler = ownersHandler({
  management: () => Resource.AccessManagement,
  // `OWNER_TENANT`, set in `infra/access.ts`: `dev` on every stage that
  // shares the dev tenant, which also links `OwnerDefaultPassword`, and `qa`
  // on `qa`, which also links `Auth0`, for the Shell's client to request
  // Change Password emails as.
  tenant: () =>
    process.env.OWNER_TENANT === "dev"
      ? { kind: "dev", defaultPassword: Resource.OwnerDefaultPassword.value }
      : { kind: "qa", clientId: Resource.Auth0.shellClientId },
});
