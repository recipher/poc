// Impersonation in the suite (ADR 0015), on as `sst dev` turns it on: the
// listed emails, the Impersonation record and lookup at the stub, and FGA,
// which says who may start one (ADR 0036): the local OpenFGA's `e2e` store,
// where global setup makes alice the one Administrator (ADR 0038).

import { fileURLToPath } from "node:url";

import { lookupClient } from "@poc/stub/stub";

import { localFga } from "../../../infra/local-fga.ts";
import { stubHost, users } from "./config.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));

/** Stands in for an `sst.Linkable`'s link: `Resource.<Name>` reads this. */
function link(properties: object) {
  return JSON.stringify({ ...properties, type: "sst.sst.Linkable" });
}

/**
 * Stands in for the `Fga` link, as `sst dev` gives it (the same properties,
 * from infra), but to the `e2e` store: `SST_RESOURCE_Fga`.
 */
export function fgaLink(): Record<string, string> {
  return { SST_RESOURCE_Fga: link(localFga(root, "e2e")) };
}

/**
 * A server's Impersonation: `POC_IMPERSONATE` listing priya, an Account
 * Owner, the `ImpersonationRecord` and `ImpersonationLookup` links at the
 * stub (the record through `AWS_ENDPOINT_URL_DYNAMODB`, which the sign-in
 * links set), and the `Fga` link.
 */
export function impersonationLinks(): Record<string, string> {
  return {
    POC_IMPERSONATE: users.priya.email,
    SST_RESOURCE_ImpersonationRecord: link({
      name: "poc-e2e-ImpersonationRecord",
    }),
    SST_RESOURCE_ImpersonationLookup: link({
      domain: stubHost,
      ...lookupClient,
    }),
    ...fgaLink(),
  };
}
