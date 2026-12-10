// Entities' stand-in for Auth0 (ADR 0029): the vendored `@poc/stub`, with
// Entities' client and the suite's Users. It holds the sign-out record too.
// Entities in Isolation hears no Events, and the suite links it no Bus, so
// its writes' Events stay in the outbox: there's nothing more to fake. Runs
// under `tsx`.

import { createStub, serveStub } from "@poc/stub/stub";

import {
  certificateFile,
  entitiesClient,
  entitiesUrl,
  keyFile,
  stubPort,
  stubUrl,
  users,
} from "./config.ts";

const stub = createStub({
  url: stubUrl,
  clients: [
    {
      clientId: entitiesClient.clientId,
      clientSecret: entitiesClient.clientSecret,
      redirectUris: [`${entitiesUrl}/auth/callback`],
      // An Isolated App signs itself out, back to its own `/` (ADR 0006).
      postLogoutRedirectUris: [`${entitiesUrl}/`],
    },
  ],
  users,
});

serveStub(stub, { port: stubPort, keyFile, certificateFile });
