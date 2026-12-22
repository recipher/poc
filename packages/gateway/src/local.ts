// `npm run dev`: the gateway on this machine (README.md, Running it locally).
import { join } from "node:path";

import { maintenanceReader } from "@poc/auth/maintenance";
import { DYNAMODB_ENDPOINT } from "@poc/db/local/constants";
import { fgaAsker, fgaReader } from "@poc/fga";
import { localLinks } from "@poc/fga/local";
import { httpAppTools } from "@poc/tools/client";

import { localCallCounter } from "./call-counter.ts";
import { serveLocalGateway } from "./local-stub.ts";

/** The callback port the README gives Claude Code. */
const callbackPort = 8976;

// The local OpenFGA's `dev` store, which says who may use External agents.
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
  maintenance: maintenanceReader(),
  // None: under `sst dev` the Apps take only the dev tenant's tokens.
  apps: [],
  client: httpAppTools({ urlOf: () => undefined }),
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
