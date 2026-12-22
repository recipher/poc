// `npm run dev`: the gateway on this machine (README.md, Running it locally).
import { join } from "node:path";

import { serveLocalGateway } from "./local-stub.ts";

/** The callback port the README gives Claude Code. */
const callbackPort = 8976;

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
  clients: [
    {
      clientId: "claude-code",
      redirectUris: [`http://localhost:${callbackPort}/callback`],
    },
  ],
});

console.log(`MCP gateway on ${resource}`);
console.log(`Its sign-in's certificate, to trust: ${certificateFile}`);
