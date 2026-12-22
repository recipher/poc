// The MCP gateway (ADR 0101): the one address External agents use the Apps'
// Tools through, as a function from an HTTP request to its response.
// `lambda.ts` serves it on a stage and `local.ts` on a developer's machine.
import { createMcpHandler, Server } from "@modelcontextprotocol/server";

import { challenge, metadataUrl, readScope } from "./contract.ts";
import { tokenCheck, type TokenRefusal } from "./token.ts";

/** What the gateway logs. No line ever holds a token, or any part of one. */
export type LogLine =
  | { event: "token_refused"; reason: TokenRefusal }
  | { event: "token_unchecked"; reason: "keys_unavailable" }
  /** The MCP SDK's own refusal or failure, by its error's name alone. */
  | { event: "mcp_error"; error: string };

export interface GatewayOptions {
  /** The address a User enters, exactly: the audience of every token. */
  resource: string;
  /** Auth0's issuer on this stage, with its trailing slash. */
  issuer: string;
  /** Reaches Auth0. */
  fetch?: typeof globalThis.fetch;
  log?: (line: LogLine) => void;
}

/** One MCP server, made afresh for each request: the gateway keeps no state. */
function mcpServer() {
  // The low-level server, since the Tools' inputs are the Apps' own JSON
  // Schemas, which `McpServer` would want as code.
  const server = new Server(
    { name: "poc", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler("tools/list", () => ({ tools: [] }));
  return server;
}

export function createGateway({
  resource,
  issuer,
  fetch,
  log = (line) => console.log(JSON.stringify(line)),
}: GatewayOptions): (request: Request) => Promise<Response> {
  const checkToken = tokenCheck({ resource, issuer, fetch });
  const { pathname: mcpPath } = new URL(resource);
  // At the well-known path alone too, for a client that ignores the address
  // the 401 gives it and guesses.
  const { pathname: metadataPath, origin } = new URL(metadataUrl(resource));
  const metadataPaths = [
    metadataPath,
    new URL(metadataUrl(`${origin}/`)).pathname,
  ];

  const mcp = createMcpHandler(mcpServer, {
    // A stream would hold a Lambda open to say that nothing had changed.
    maxSubscriptions: 0,
    onerror: ({ name }) => log({ event: "mcp_error", error: name }),
    logger: {},
  });

  return async (request) => {
    const { pathname } = new URL(request.url);
    if (metadataPaths.includes(pathname)) {
      return Response.json({
        resource,
        authorization_servers: [issuer],
        scopes_supported: [readScope],
        bearer_methods_supported: ["header"],
      });
    }
    if (pathname !== mcpPath) {
      return new Response("Not found", { status: 404 });
    }

    const checked = await checkToken(request.headers.get("authorization"));
    if (checked.kind === "refused") {
      log({ event: "token_refused", reason: checked.reason });
      return new Response(null, {
        status: 401,
        headers: { "www-authenticate": challenge(resource) },
      });
    }
    if (checked.kind === "unavailable") {
      // Not a 401: the User needn't sign in again.
      log({ event: "token_unchecked", reason: "keys_unavailable" });
      return new Response(null, { status: 503 });
    }

    const { token, claims } = checked;
    return mcp.fetch(request, {
      authInfo: {
        token,
        clientId: String(claims.azp ?? claims.client_id ?? ""),
        scopes: String(claims.scope).split(" "),
        expiresAt: claims.exp,
        extra: { claims },
      },
    });
  };
}
