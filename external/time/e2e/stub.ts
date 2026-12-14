// Time's stand-in for Auth0 (ADR 0029): the vendored `@poc/stub`, with
// Time's client and the suite's Users. It holds the sign-out record too,
// and stands in for the platform's Bus and Realtime, so Time's writes reach
// its pages as Nudges (`nudges.ts`). Time in Isolation hears no Events:
// there's nothing more to fake. Runs under `tsx`.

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
import { acceptedEvents, attachBroker, putEvents } from "./nudges.ts";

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
  // Time's Events, at `AWS_ENDPOINT_URL_EVENTBRIDGE`, and the list of
  // them a spec checks.
  answer: async (ctx) => (await putEvents(ctx)) || acceptedEvents(ctx),
});

const server = serveStub(stub, { port: stubPort, keyFile, certificateFile });
// Browsers connect to the broker here, as to IoT.
attachBroker(server);
