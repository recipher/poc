// Track's stand-in for Auth0 (ADR 0029): the vendored `@poc/stub`, with
// Track's client and the suite's Users. It holds the sign-out record too.
// Track in Isolation hears no Events, and the suite links it no Bus: there's
// nothing more to fake. Runs under `tsx`.

import { createStub, serveStub } from "@poc/stub/stub";

import {
  certificateFile,
  trackClient,
  trackUrl,
  keyFile,
  stubPort,
  stubUrl,
  users,
} from "./config.ts";

const stub = createStub({
  url: stubUrl,
  clients: [
    {
      clientId: trackClient.clientId,
      clientSecret: trackClient.clientSecret,
      redirectUris: [`${trackUrl}/auth/callback`],
      // An Isolated App signs itself out, back to its own `/` (ADR 0006).
      postLogoutRedirectUris: [`${trackUrl}/`],
    },
  ],
  users,
});

serveStub(stub, { port: stubPort, keyFile, certificateFile });
