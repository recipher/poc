import { Resource } from "sst";

import { authorizerHandler } from "../src/server/authorizer.ts";

/** The `Realtime` authoriser's Lambda (`infra/realtime.ts`), `dev: false`. */
export const handler = authorizerHandler(() => ({
  nudges: Resource.Nudges,
  nudgesSecret: Resource.NudgesSecret,
}));
