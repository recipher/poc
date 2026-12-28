// Files' stand-in for Auth0 (ADR 0029): the vendored `@poc/stub`, with
// Files' client and the suite's Users. It holds the sign-out record too.
// Files in Isolation hears no Events and announces none: there's nothing
// more to fake. Runs under `tsx`.

import { createStub, serveStub } from "@poc/stub/stub";

import {
  certificateFile,
  filesClient,
  filesUrl,
  keyFile,
  stubPort,
  stubUrl,
  users,
} from "./config.ts";

const stub = createStub({
  url: stubUrl,
  clients: [
    {
      clientId: filesClient.clientId,
      clientSecret: filesClient.clientSecret,
      redirectUris: [`${filesUrl}/auth/callback`],
      // An Isolated App signs itself out, back to its own `/` (ADR 0006).
      postLogoutRedirectUris: [`${filesUrl}/`],
    },
  ],
  users,
});

serveStub(stub, { port: stubPort, keyFile, certificateFile });
