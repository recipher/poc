import { Resource } from "sst";

import { functionUrlHandler } from "./function-url.ts";
import { createGateway } from "./gateway.ts";

const resource = process.env.GATEWAY_URL;
if (!resource) throw new Error("GATEWAY_URL isn't set.");

/** The gateway on a stage (`infra/gateway.ts`). */
export const handler = functionUrlHandler(
  new URL(resource).origin,
  createGateway({ resource, issuer: `https://${Resource.Auth0.domain}/` }),
);
