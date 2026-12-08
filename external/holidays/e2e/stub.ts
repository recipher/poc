// Holidays' stand-in for Auth0 (ADR 0029): the vendored `@poc/stub`, with
// Holidays' client and the suite's Users. It holds the sign-out record too.
// Holidays in Isolation hears no Events and sends none, so there's nothing
// more to fake. Runs under `tsx`.

import { createStub, serveStub } from "@poc/stub/stub";

import {
  certificateFile,
  holidaysClient,
  holidaysUrl,
  keyFile,
  stubPort,
  stubUrl,
  users,
} from "./config.ts";

const stub = createStub({
  url: stubUrl,
  clients: [
    {
      clientId: holidaysClient.clientId,
      clientSecret: holidaysClient.clientSecret,
      redirectUris: [`${holidaysUrl}/auth/callback`],
      // An Isolated App signs itself out, back to its own `/` (ADR 0006).
      postLogoutRedirectUris: [`${holidaysUrl}/`],
    },
  ],
  users,
});

serveStub(stub, { port: stubPort, keyFile, certificateFile });
