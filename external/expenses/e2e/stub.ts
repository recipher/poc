// Expenses' stand-in for Auth0 (ADR 0029): the vendored `@poc/stub`, with
// Expenses' client and the suite's Users. It holds the sign-out record too.
// Expenses in Isolation hears no Events, and the suite links it no Bus: there's
// nothing more to fake. Runs under `tsx`.

import { createStub, serveStub } from "@poc/stub/stub";

import {
  certificateFile,
  expensesClient,
  expensesUrl,
  keyFile,
  stubPort,
  stubUrl,
  users,
} from "./config.ts";

const stub = createStub({
  url: stubUrl,
  clients: [
    {
      clientId: expensesClient.clientId,
      clientSecret: expensesClient.clientSecret,
      redirectUris: [`${expensesUrl}/auth/callback`],
      // An Isolated App signs itself out, back to its own `/` (ADR 0006).
      postLogoutRedirectUris: [`${expensesUrl}/`],
    },
  ],
  users,
});

serveStub(stub, { port: stubPort, keyFile, certificateFile });
