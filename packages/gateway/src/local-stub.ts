// The gateway against the stub in place of Auth0, for a developer's machine:
// no tenant, no AWS and nothing deployed.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { getCACertificates, setDefaultCACertificates } from "node:tls";

import { toNodeHandler } from "@modelcontextprotocol/node";

import { emailClaim } from "@poc/auth/core/email-claim";
import { ensureCertificate } from "@poc/stub/certificate";
import {
  createStub,
  serveStub,
  type StubExternalAgent,
  type StubUser,
} from "@poc/stub/stub";

import { readScope } from "./contract.ts";
import { createGateway, type GatewayOptions, type LogLine } from "./gateway.ts";

export interface LocalGatewayOptions {
  port: number;
  /** The stub's own, on https. */
  stubPort: number;
  /** Where the stub's certificate is kept. */
  certificateDir: string;
  users: Record<string, StubUser>;
  clients: StubExternalAgent[];
  asker: GatewayOptions["asker"];
  log?: (line: LogLine) => void;
}

/** Starts both, and says where the gateway is and how to stop them. */
export async function serveLocalGateway({
  port,
  stubPort,
  certificateDir,
  users,
  clients,
  asker,
  log,
}: LocalGatewayOptions) {
  const files = await ensureCertificate(certificateDir);
  // The gateway reads the stub's keys from this process.
  setDefaultCACertificates([
    ...getCACertificates("default"),
    readFileSync(files.certificateFile, "utf8"),
  ]);

  // Plain `localhost`, since Node, and so most MCP clients, can't resolve
  // `*.localhost`.
  const resource = `http://localhost:${port}/mcp`;
  const stubUrl = `https://localhost:${stubPort}`;
  const stub = serveStub(
    createStub({
      url: stubUrl,
      clients: [],
      users,
      externalAgents: {
        gateway: resource,
        scope: readScope,
        emailClaim,
        clients,
      },
    }),
    { port: stubPort, ...files },
  );
  const gateway = createServer(
    toNodeHandler({
      fetch: createGateway({ resource, issuer: `${stubUrl}/`, asker, log }),
    }),
  );
  await new Promise<void>((resolve) =>
    gateway.listen(port, "localhost", resolve),
  );

  return {
    resource,
    certificateFile: files.certificateFile,
    stop() {
      gateway.close();
      stub.close();
      gateway.closeAllConnections();
      stub.closeAllConnections();
    },
  };
}
