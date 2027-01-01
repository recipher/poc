import { join } from "node:path";

import { DYNAMODB_ENDPOINT } from "@poc/db/local/constants";
import { fgaAsker, fgaReader } from "@poc/fga";
import { localLinks } from "@poc/fga/local";

import { localCallCounter } from "./call-counter.ts";
import { serveLocalGateway } from "./local-stub.ts";
import { timelyMaintenance } from "./maintenance.ts";
import { standIn } from "./stand-in.ts";

const callbackPort = 8976;

const fga = fgaReader(localLinks("dev").reader);

const { resource, certificateFile } = await serveLocalGateway({
  port: 5184,
  stubPort: 5185,
  certificateDir: join(import.meta.dirname, "../.certificate"),
  // Seeded Owners, whom the local FGA knows by email: a Worker's and an
  // Account's.
  users: {
    "auth0|sanne": {
      name: "Sanne Visser",
      email: "sannevisser@recipher.co.uk",
    },
    "auth0|priya": { name: "Priya Shah", email: "priyashah@recipher.co.uk" },
  },
  asker: (email) => fgaAsker({ client: fga, email }),
  countCall: localCallCounter(DYNAMODB_ENDPOINT, "poc-local-GatewayCalls"),
  maintenance: timelyMaintenance(),
  // Under `sst dev` the Apps take only the dev tenant's tokens.
  ...standIn(),
  shellUrl: "http://platform.poc.localhost:5173",
  clients: [
    {
      clientId: "claude-code",
      redirectUris: [`http://localhost:${callbackPort}/callback`],
    },
  ],
});

console.log(`MCP gateway on ${resource}`);
console.log(`Its sign-in's certificate, to trust: ${certificateFile}`);
