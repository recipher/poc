// Impersonation in the suite (ADR 0015), on as `sst dev` turns it on: the
// listed emails, the Impersonation record and lookup at the stub, and FGA,
// which says who may start one (ADR 0036): the local OpenFGA's `e2e` store,
// where global setup makes alice the one Administrator (ADR 0038).

import { lookupClient } from "@poc/stub/stub";

import { stubHost, users } from "./config.ts";
import { fgaLink } from "./fga.ts";

function link(properties: object) {
  return JSON.stringify({ ...properties, type: "sst.sst.Linkable" });
}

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
