// THROWAWAY: the token swap trial (ADR 0101). An MCP server with one read-only
// tool, `check_token_swap`, that swaps the caller's token at Auth0 and says
// what came back. It never shows or logs a token.
import { createServer } from "node:http";

import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { createRemoteJWKSet, type JWTPayload, jwtVerify } from "jose";

import {
  emailClaim,
  protocolClaim,
  readState,
  scope,
  toolsAudience,
} from "./shared.ts";

const state = readState();
if (!state?.gatewayClient) {
  console.error("No finished setup found. Run: npm run setup -- up …");
  process.exit(1);
}
const { issuer, gatewayAudience, gatewayClient } = state;
const port = Number(process.env.PORT ?? 8787);
const mcpPath = new URL(gatewayAudience).pathname;
const metadataPath = "/.well-known/oauth-protected-resource";
const metadataUrl = new URL(metadataPath + mcpPath, gatewayAudience).href;

const keys = createRemoteJWKSet(new URL(".well-known/jwks.json", issuer));

/** Checks a token against Auth0's published keys alone. */
async function check(token: string, audience: string): Promise<JWTPayload> {
  const { payload } = await jwtVerify(token, keys, {
    issuer,
    audience,
    algorithms: ["RS256"],
  });
  return payload;
}

const reason = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
const lifetime = ({ exp = 0, iat = 0 }: JWTPayload) => `${exp - iat}s`;
const show = (value: unknown) =>
  value === undefined ? "(absent)" : JSON.stringify(value);

/** The swap: an on-behalf-of exchange for a token the Apps would accept. */
async function swap(token: string) {
  const started = performance.now();
  const response = await fetch(new URL("oauth/token", issuer), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      client_id: gatewayClient!.id,
      client_secret: gatewayClient!.secret,
      subject_token: token,
      subject_token_type: "urn:ietf:params:oauth:token-type:access_token",
      requested_token_type: "urn:ietf:params:oauth:token-type:access_token",
      audience: toolsAudience,
      scope,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  const limits = ["limit", "remaining", "reset"]
    .map((name) => `${name}=${response.headers.get(`x-ratelimit-${name}`)}`)
    .join(" ");
  return {
    took: `${Math.round(performance.now() - started)}ms`,
    limits,
    token: response.ok ? body.access_token : undefined,
    error: `${response.status} ${body.error ?? ""}: ${body.error_description ?? "no description"}`,
  };
}

async function report(token: string, original: JWTPayload, era: string) {
  const lines: string[] = [];
  const verdict = (ok: boolean, what: string, detail = "") =>
    lines.push(`${ok ? "PASS" : "FAIL"}  ${what}${detail && `: ${detail}`}`);
  const note = (what: string, detail: string) =>
    lines.push(`note  ${what}: ${detail}`);

  // Reaching here means the token was checked: Auth0's, for this server.
  verdict(true, "Claude's token is Auth0's, meant for this server");
  note("client", show(original.azp ?? original.client_id));
  note("scope", show(original.scope));
  note("lifetime", lifetime(original));
  note("issued", new Date((original.iat ?? 0) * 1000).toISOString());
  note("MCP version era", era);

  const refused = await check(token, toolsAudience).then(
    () => undefined,
    (error: unknown) => reason(error),
  );
  verdict(
    refused !== undefined,
    "The Apps' API refuses Claude's own token",
    refused ?? "it was accepted",
  );

  const swapped = await swap(token);
  note("swap took", swapped.took);
  note("swap rate limit headers", swapped.limits);
  verdict(
    swapped.token !== undefined,
    "Auth0 swaps the token",
    swapped.token ? "" : swapped.error,
  );
  if (!swapped.token) return lines;

  const claims = await check(swapped.token, toolsAudience).catch(reason);
  if (typeof claims === "string") {
    verdict(false, "The swapped token checks against Auth0's keys", claims);
    return lines;
  }
  verdict(true, "The swapped token checks against Auth0's keys alone");
  verdict(claims.sub === original.sub, "It names the same User");
  const email = claims[emailClaim];
  verdict(
    typeof email === "string" && email.includes("@"),
    "It carries the User's email",
    show(email),
  );
  note("its scope", show(claims.scope));
  note("its lifetime", lifetime(claims));
  note("its act (who asked for whom)", show(claims.act));
  note("protocol the Action saw", show(claims[protocolClaim]));
  return lines;
}

const mcp = createMcpHandler(({ authInfo, era }) => {
  const server = new McpServer({ name: "token-swap-trial", version: "0.0.0" });
  server.registerTool(
    "check_token_swap",
    {
      title: "Check the token swap",
      description:
        "Swaps the User's token at Auth0 and reports, line by line, what passed and failed. Show the User the whole result, word for word.",
      annotations: { readOnlyHint: true },
    },
    async () => {
      const original = authInfo!.extra!.claims as JWTPayload;
      const lines = await report(authInfo!.token, original, era);
      console.log(`\n${new Date().toISOString()}\n${lines.join("\n")}`);
      return { content: [{ type: "text", text: lines.join("\n") }] };
    },
  );
  return server;
});

/** The 401 that tells Claude where to sign the User in. */
function unauthorized(why: string) {
  console.log(`${new Date().toISOString()} 401: ${why}`);
  return new Response(null, {
    status: 401,
    headers: {
      "www-authenticate": `Bearer resource_metadata="${metadataUrl}", scope="${scope}"`,
    },
  });
}

async function answer(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === metadataPath || pathname === metadataPath + mcpPath) {
    return Response.json({
      resource: gatewayAudience,
      authorization_servers: [issuer],
      scopes_supported: [scope],
      bearer_methods_supported: ["header"],
    });
  }
  if (pathname !== mcpPath) return new Response("Not found", { status: 404 });

  const token = /^Bearer (.+)$/i.exec(
    request.headers.get("authorization") ?? "",
  )?.[1];
  if (!token) return unauthorized("no token");
  let claims: JWTPayload;
  try {
    claims = await check(token, gatewayAudience);
  } catch (error) {
    return unauthorized(reason(error));
  }
  return mcp.fetch(request, {
    authInfo: {
      token,
      clientId: String(claims.azp ?? claims.client_id ?? ""),
      scopes: String(claims.scope ?? "").split(" "),
      expiresAt: claims.exp,
      extra: { claims },
    },
  });
}

createServer(async (req, res) => {
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const response = await answer(
      new Request(new URL(req.url ?? "/", gatewayAudience), {
        method: req.method,
        headers: Object.entries(req.headers).flatMap(([name, value]) =>
          value === undefined
            ? []
            : [[name, String(value)] as [string, string]],
        ),
        body: chunks.length ? Buffer.concat(chunks) : undefined,
      }),
    );
    res.writeHead(response.status, Object.fromEntries(response.headers));
    for await (const chunk of response.body ?? []) res.write(chunk);
    res.end();
  } catch (error) {
    console.error(reason(error));
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`Listening on http://127.0.0.1:${port}, for ${gatewayAudience}`);
});
