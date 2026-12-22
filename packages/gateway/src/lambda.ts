import { Resource } from "sst";

import { fgaAsker, fgaReader, fgaReaderLink, unavailableAsker } from "@poc/fga";

import { functionUrlHandler } from "./function-url.ts";
import { createGateway } from "./gateway.ts";

const resource = process.env.GATEWAY_URL;
if (!resource) throw new Error("GATEWAY_URL isn't set.");

const link = fgaReaderLink(Resource);
const client = link && fgaReader(link);

/** The gateway on a stage (`infra/gateway.ts`). */
export const handler = functionUrlHandler(
  new URL(resource).origin,
  createGateway({
    resource,
    issuer: `https://${Resource.Auth0.domain}/`,
    asker: (email) =>
      client ? fgaAsker({ client, email }) : unavailableAsker(),
  }),
);
