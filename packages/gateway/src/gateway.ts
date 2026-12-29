// The MCP gateway (ADR 0101): the one address External agents use the Apps'
// Tools through, as a function from an HTTP request to its response.
// `lambda.ts` serves it on a stage and `local.ts` on a developer's machine.
import { createMcpHandler, Server } from "@modelcontextprotocol/server";

import type { Asker } from "@poc/fga";

import type { CallCounter } from "./call-counter.ts";
import { callGate } from "./call-gate.ts";
import { callLimit, requestLimit } from "./call-limit.ts";
import { challenge, metadataUrl, readScope } from "./contract.ts";
import type { LogLine } from "./log.ts";
import { type GatewayAuth, tokenSwap } from "./swap.ts";
import { tokenCheck } from "./token.ts";
import {
  type Caller,
  gatewayTools,
  type GatewayToolsOptions,
} from "./tools.ts";

export interface GatewayOptions extends GatewayToolsOptions {
  /** The address a User enters, exactly: the audience of every token. */
  resource: string;
  /** Auth0's issuer on this stage, with its trailing slash. */
  issuer: string;
  /** What the gateway swaps a token with. */
  auth: GatewayAuth;
  /** Asks FGA as the User with an email: a new asker for each call. */
  asker: (email: string) => Asker;
  /** Counts a User's calls, for the call limit. */
  countCall: CallCounter;
  /** Reaches Auth0. */
  fetch?: typeof globalThis.fetch;
  log?: (line: LogLine) => void;
}

/**
 * One MCP server, made afresh for each request, for `caller`: it keeps no
 * state of its own.
 */
function mcpServer(tools: ReturnType<typeof gatewayTools>, caller: Caller) {
  // The low-level server, since the Tools' inputs are the Apps' own JSON
  // Schemas, which `McpServer` would want as code.
  const server = new Server(
    { name: "poc", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler("tools/list", async () => ({
    tools: await tools.list(caller),
  }));
  server.setRequestHandler("tools/call", ({ params }) =>
    tools.call(params.name, params.arguments ?? {}, caller),
  );
  return server;
}

export function createGateway({
  resource,
  issuer,
  auth,
  asker,
  countCall,
  fetch,
  log = (line) => console.log(JSON.stringify(line)),
  ...offered
}: GatewayOptions): (request: Request) => Promise<Response> {
  const checkToken = tokenCheck({ resource, issuer, fetch });
  const overRequestLimit = requestLimit({ countCall, log });
  const tools = gatewayTools({
    ...offered,
    swap: tokenSwap({ issuer, auth, fetch, log }),
    refusalOf: callGate(asker),
    overLimit: callLimit({ countCall, log }),
    log,
  });
  const { pathname: mcpPath } = new URL(resource);
  // At the well-known path alone too, for a client that ignores the address
  // the 401 gives it and guesses.
  const { pathname: metadataPath, origin } = new URL(metadataUrl(resource));
  const metadataPaths = [
    metadataPath,
    new URL(metadataUrl(`${origin}/`)).pathname,
  ];

  const mcp = createMcpHandler(
    // Set below, from the checked token.
    ({ authInfo }) => mcpServer(tools, authInfo!.extra!.caller as Caller),
    {
      // A stream would hold a Lambda open to say that nothing had changed.
      maxSubscriptions: 0,
      onerror: ({ name }) => log({ event: "mcp_error", error: name }),
      logger: {},
    },
  );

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
    const agent = String(claims.azp ?? claims.client_id ?? "");
    const limited = await overRequestLimit(claims.sub);
    if (limited) {
      log({ event: "request_over_limit", sub: claims.sub, agent });
      return new Response(limited.message, {
        status: 429,
        headers: { "retry-after": String(limited.seconds) },
      });
    }
    return mcp.fetch(request, {
      authInfo: {
        token,
        clientId: agent,
        scopes: String(claims.scope).split(" "),
        expiresAt: claims.exp,
        extra: { caller: { token, claims, agent } satisfies Caller },
      },
    });
  };
}
