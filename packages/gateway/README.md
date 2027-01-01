# @poc/gateway

The MCP gateway: the one address a **User** gives an **External agent**, such as Claude, to use the Apps’ **Tools** as them ([ADR 0101](../../docs/adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)). It isn’t an App: it has no pages, no navigation entry and no Session cookie, and the Shell doesn’t frame it.

## How it answers

`createGateway` (`src/gateway.ts`) maps an HTTP request to a response, keeping only the Apps’ Tool lists and [swapped tokens](#a-call) in memory. `src/stage.ts` wires it from a stage’s links and environment (used by `src/lambda.ts` and e2e); `src/local.ts` runs it locally.

- **The address has a path**, `/mcp`, and must be the exact same string everywhere: what a User enters, the resource in metadata, and the audience Auth0 puts in the token. A trailing-slash mismatch breaks every token.
- **Discovery.** Without a valid token, the answer is 401 with `WWW-Authenticate` naming the protected-resource metadata and `read:tools`, without saying why the token was refused (the log does).
- **The token** must be signed by this stage’s Auth0 issuer, meant for the gateway, unexpired, and carry `read:tools`. If Auth0’s keys can’t be read, the answer is 503 (not 401) so nobody is prompted to sign in again during an outage.
- **Who may call a Tool** is asked of FGA on every call (`src/call-gate.ts`): `can_use_external_agents` on `platform:poc` ([ADR 0102](../../docs/adr/0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)). Only [suite Maintenance](#maintenance) runs before it. A User not on the list can still connect and list Tools, but every call is refused as a plain-text tool error (never a protocol error) so the External agent can explain why. Nothing is cached between calls. See [Who may use External agents](../../docs/development/external-agents.md#who-may-use-external-agents).
- **Both protocol versions** (2026-07-28 and earlier) are handled statelessly via the MCP SDK’s `createMcpHandler` with subscriptions disabled, since a stream would hold a Lambda open.
- **The log never holds a token**, Tool input, result or raw error message: only what `LogLine` (`src/log.ts`) allows.

On a stage, CloudFront sets `WWW-Authenticate` on every answer because Lambda renames the header on its way out (`infra/gateway.ts`). Consequently `challenge` (`src/contract.ts`) has one fixed value for every refusal.

## The Tools

`src/tools.ts` exposes Tools from every App flagged `tools` in `@poc/chrome` via `@poc/tools`’ client and gatherer ([`@poc/tools`](../tools/README.md#the-callers-side)), sharing names, descriptions, inputs and results with the Assistant.

- **Only read-only Tools** (`readOnlyHint`) are listed or callable; the gateway never sends a `step`, so an App whose Tool has started acting since listing refuses the call.
- **Every User gets one list.** A User an App refuses is still offered its Tools and told they have no access on call. Until a cold server has fetched an App’s list through a User the App admits, that App’s Tools are absent from its list.
- **Links are full addresses**: Shell paths under link keys get the Shell’s origin (`src/links.ts`).
- **Failures return fixed-wording tool errors**, never raw App faults. An App vendored before the gateway’s credential refuses it, which surfaces as not answering.
- **Each App has its own gatherer**, isolating one App’s latency or failure from the rest.
- **`withoutHolidays` in `infra/gateway.ts`** omits all Tools that carry Holidays’ data on the next deploy.

### A call

After [who may call](#how-it-answers) and [the limits](#the-limits), the gateway swaps the token, signs a credential for the App ([`@poc/auth`](../auth/README.md#the-gateways-credential)) and runs the Tool.

- **The swap** (`src/swap.ts`) uses Auth0’s [on-behalf-of exchange](https://auth0.com/docs/secure/call-apis-on-users-behalf/on-behalf-of-token-exchange); the External agent’s token goes only to Auth0.
- **Swapped tokens are cached in memory** under the exact input token until it expires or 30 s before the swapped token’s expiry, whichever comes first; concurrent calls with the same token share one swap.
- **Failed swaps back off for 10 s** per token (or globally on Auth0 429); already-swapped tokens keep working.
- **When Auth0 refuses to swap**, the External agent sees a generic confirmation error and no App is called (a blocked User looks the same as an outage; Auth0’s status and code are in the log).

### Maintenance

The gateway reads the same switch as every package (30 s cache, [ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)), waiting at most 1 s for a read (`src/maintenance.ts`) before falling back to its last value.

- **Under suite Maintenance**, every call is refused immediately after the token check (no FGA, count, swap or App; logged as `suite_maintenance`). Listing Tools returns the last cached list, or a protocol error if none is cached (an empty list would look like there are no Tools).
- **Under one App’s Maintenance**, that App answers for itself and other Apps keep working (logged as `maintenance`).

### The limits

- **120 authenticated requests/min per User** (`src/call-limit.ts`), checked right after the token check before MCP dispatch (includes listing, `initialize`, and Maintenance/FGA refusals; excludes metadata, 404, 401 and 503). Excess requests get HTTP `429` with `Retry-After` (`request_over_limit`).
- **60 calls/min per User** (`src/call-limit.ts`), counting every call by an authorised User regardless of outcome (excluding listing and earlier refusals), on clock minutes (`over_limit`).
- **Both counts** live in `GatewayCallsTable` (DynamoDB, keyed by `sub` and minute, TTL-expired; the gateway has `UpdateItem` only). Counting waits at most 1 s and **fails open** (`request_uncounted` / `call_uncounted`) since the limits guard load rather than authorization.
- **Concurrency cap of 20** on a stage (`reservedConcurrency` in `infra/gateway.ts`); beyond that Lambda returns a bare 429. Reserved from the AWS account’s limit, so a deploy fails if fewer than 100 would remain unreserved.

## Connections

A User’s **Connections** are Auth0’s grants to External agents for the gateway ([ADR 0102](../../docs/adr/0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)). `src/connections.ts` is the one place that defines which grants count (the User’s, for this gateway’s exact address) and re-checks each returned grant before deleting. Never use Auth0’s `DELETE /api/v2/grants?user_id=`, which deletes every grant the User has. Ending all of a User’s Connections times out after 5 s so a stalled Auth0 never makes a completed block or Email change look failed.

`src/external-agents.ts` is the approved list: the deploy imports each into Auth0 from it, and Settings names Connections by it.

## Running it locally

Needs no Auth0 tenant, AWS or `sst dev`: [`@poc/stub`](../stub/README.md) signs you in, local OpenFGA’s `dev` store gates calls, DynamoDB Local counts them, and `POC_MAINTENANCE` enables [Maintenance](../../docs/development/maintenance.md#maintenance-locally).

```sh
npm run fga:dev
npm run fga:external-agents -- --local add sannevisser@recipher.co.uk
npm run dev -w @poc/gateway
```

It offers the Tools of a stand-in App in the gateway’s own process (`src/stand-in.ts`), because Apps under `sst dev` accept only the dev tenant’s tokens. Its records are made up and their links open no page. Its Tools show the main kinds of answer: records with full links, a record not found, and an App that fails. A fourth acts, so the gateway leaves it out and refuses it by name.

Sign-in, the swap, the FGA check, the limits and Maintenance work as on a stage, but the stand-in skips an App’s own checks of the gateway’s credential and of who may use its Tools. The [e2e suite](../e2e/README.md#the-mcp-gateway) covers those, with the gateway, Apps and stub together.

This serves the gateway at `http://localhost:5184/mcp` and the stub at `https://localhost:5185` with two seeded Owners. The stub’s certificate is generated in `packages/gateway/.certificate/`. To connect Claude Code from the repo root:

```sh
claude mcp add --transport http --client-id claude-code --callback-port 8976 poc-local http://localhost:5184/mcp
NODE_EXTRA_CA_CERTS="$PWD/packages/gateway/.certificate/cert.pem" claude
```

Then run `/mcp`, choose `poc-local` and sign in (the browser warns once about the certificate; the stub forgets Connections on stop; `claude mcp remove poc-local` removes it). Claude Code can connect only locally: on `qa` it isn’t an approved External agent (ADR 0102).

`qa`’s setup is in [`docs/development/external-agents.md`](../../docs/development/external-agents.md#a-stages-external-agents). No personal stage has a gateway.

## Tests

`frontDoor()` (`src/testing.ts`) exercises the HTTP front door with real MCP clients (both protocol versions), real Auth0-signed tokens, and faked backends — prefer testing there over internal units. `src/call-limit.test.ts` uses DynamoDB Local (needs Docker); `src/local-stub.test.ts` tests the full HTTP sign-in and swap flow against the stub, and the stand-in App’s answers.
