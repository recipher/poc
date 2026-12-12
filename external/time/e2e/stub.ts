// Time's stand-in for Auth0 (ADR 0029): the vendored `@poc/stub`, with
// Time's client and the suite's Users. It holds the sign-out record too.
// Time in Isolation hears no Events and writes none: there's nothing more to
// fake. Runs under `tsx`.

import { createStub, serveStub } from "@poc/stub/stub";

import {
  certificateFile,
  keyFile,
  stubPort,
  stubUrl,
  timeClient,
  timeUrl,
  users,
} from "./config.ts";

const stub = createStub({
  url: stubUrl,
  clients: [
    {
      clientId: timeClient.clientId,
      clientSecret: timeClient.clientSecret,
      redirectUris: [`${timeUrl}/auth/callback`],
      // An Isolated App signs itself out, back to its own `/` (ADR 0006).
      postLogoutRedirectUris: [`${timeUrl}/`],
    },
  ],
  users,
});

serveStub(stub, { port: stubPort, keyFile, certificateFile });
