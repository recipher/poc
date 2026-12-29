# @poc/gateway

The MCP gateway: the one address a **User** gives an **External agent**, such as Claude, to use the Apps' **Tools** as them ([ADR 0101](../../docs/adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)). It isn't an App: it has no pages, no navigation entry and no Session cookie, and the Shell doesn't frame it.

## How it answers

`createGateway` (`src/gateway.ts`) is a function from an HTTP request to its response, and keeps nothing between them but the Apps' lists of Tools and [swapped tokens](#a-call), in memory. `src/stage.ts` makes it from a stage's links and environment, which `src/lambda.ts` serves, and the e2e suite too. `src/local.ts` serves it on your machine.

- **The address has a path**, `/mcp`, and is the same string everywhere: what a User enters, the resource in the metadata, and the audience Auth0 puts in the token. A difference of one slash makes every token another audience's.
- **Discovery.** Without a good token, the answer is a 401 whose `WWW-Authenticate` names the protected-resource metadata and the permission, `read:tools`. The metadata names Auth0, and the External agent finds the rest from there. It never says why a token was refused: the log does.
- **The token** must be signed by Auth0, from this stage's issuer, meant for the gateway, unexpired, and have `read:tools`. When Auth0's keys can't be read the answer is a 503, not a 401, so nobody is asked to sign in again over an outage.
- **Who may call a Tool** is asked of FGA on every call, as the User whose email the token carries (`src/call-gate.ts`): `can_use_external_agents` on `platform:poc` ([ADR 0102](../../docs/adr/0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)). Only [the suite's Maintenance](#maintenance) comes before it, so every Tool is behind it. A User not on the list still connects and lists Tools, but each call is refused. FGA not answering, or a token with no email, refuses it too. Each is a tool error in plain words, never a protocol error, so the External agent can say why. Nothing is remembered between calls. [Who may use External agents](../../docs/development/external-agents.md#who-may-use-external-agents) has who is on the list, and how soon taking someone off it stops them.
- **Both protocol versions**, 2026-07-28 and the ones before it, each request alone, through the MCP TypeScript SDK's `createMcpHandler`. It offers no subscriptions, which would hold a Lambda open to say that nothing had changed.
- **The log never holds a token**, a Tool's input or its result, or an error's message, which might quote one: only what `LogLine` (`src/log.ts`) allows. Each call is one line, refused or not, and each swap one, with its duration and what failed.

On a stage, CloudFront sets `WWW-Authenticate`, on every answer, because Lambda renames the header on its way out (`infra/gateway.ts`). So `challenge` (`src/contract.ts`) has one value for every refusal: one that varied would be lost there.

## The Tools

`src/tools.ts` offers the Tools of every App flagged `tools` in `@poc/chrome`, through the Shell's own client and gatherer ([`@poc/tools`](../tools/README.md#the-callers-side)), so names, descriptions, inputs and results are the Assistant's.

- **Only a Tool that says it reads** is offered, marked `readOnlyHint`. One that acts, or doesn't say, is neither listed nor run by its exact name. The gateway never sends a `step`, so an App whose Tool has begun to act since it was listed refuses the call.
- **Every User gets one list.** A User an App refuses is still offered its Tools, and told they have no access when they call one. The exception is a server that has no list of that App's: it can learn one only through a User the App lets in, so until then that App's Tools are missing from its list.
- **Links are full addresses.** A Shell path under a link's key gets the Shell's origin (`src/links.ts`). Nothing else in a result changes.
- **What goes wrong is a tool error in fixed words**, never the App's own fault: a refusal or wrong input in the Tool's words, no access, Maintenance, an App that didn't answer, or a result over the Assistant's limit. An App vendored before the gateway's credential refuses it, which reads as not answering.
- **One App's trouble stays its own.** Each has a gatherer to itself, so a call waits for its own App's list alone.
- **Tools that carry Holidays' data** are offered. `withoutHolidays` in `infra/gateway.ts` leaves them all out, at the next deploy.

### A call

After the [check of who may call](#how-it-answers) and [the limit](#the-limits), the gateway swaps the token, signs a credential for the one App ([`@poc/auth`](../auth/README.md#the-gateways-credential)) and runs the Tool.

- **The swap** (`src/swap.ts`) is Auth0's [on-behalf-of exchange](https://auth0.com/docs/secure/call-apis-on-users-behalf/on-behalf-of-token-exchange), as the gateway's own client. The External agent's token goes to Auth0 and nowhere else.
- **A swapped token is kept** in this server's memory, under the exact token it was swapped from, until that token expires or 30 seconds before its own expiry, whichever is first. Calls at once with one token share one swap.
- **After a failed swap** Auth0 isn't asked again for that token for 10 seconds, or for any token where it said there were too many (a 429), and calls meanwhile are refused as if it had been. A token already swapped goes on working.
- **When Auth0 won't swap**, the External agent is told that the sign-in couldn't confirm the Connection, and no App is asked. A blocked User reads the same as an outage: the log has Auth0's status and code.

### Maintenance

The gateway reads the same switch as every package, and keeps it 30 seconds ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)). It waits a second at most for a read (`src/maintenance.ts`), then goes by what it last read.

- **Under the suite's**, every call is refused in plain words, straight after the check of its token: no FGA, count, swap or App. The log's outcome is `suite_maintenance`.
- **Listing Tools** then gives the last list this server knows, however old, and asks nobody. A server that knows none answers with a protocol error, since an empty list would read as there being no Tools.
- **Under one App's**, that App answers for itself, so its Tools say so and the others' work. The outcome is `maintenance`.

### The limits

- **A User may make 120 authenticated requests a minute** (`src/call-limit.ts`), counted across servers right after the token check and before MCP dispatch (so listing Tools, `initialize`, and calls refused by Maintenance or FGA all count). The next is refused with HTTP `429` and a `Retry-After` header saying in how many seconds to try again, and logged as `request_over_limit`. Metadata, 404, 401 and 503 answers aren't counted.
- **A User may make 60 calls a minute** (`src/call-limit.ts`), counted across servers. The next is refused, saying in how many seconds to try again, and logged as `over_limit`. Minutes are the clock's, so 60 calls at the end of one and 60 at the start of the next are all let through.
- **What counts towards the 60-call limit** is every call by a User who may use External agents, whatever comes of it. Listing Tools doesn't, nor does a call refused before the count (including one refused by the 120-request limit).
- **Both counts** are in one DynamoDB table, `GatewayCallsTable`: a row for each User's `sub` and minute, with separate counters for requests and calls, which DynamoDB deletes by itself some time after. The gateway may only `UpdateItem` there.
- **A request or call that can't be counted runs.** Both limits guard how busy the gateway and Apps are, not what anyone may see, and the cap below still holds a loop back. Each waits a second at most, and the log has a `request_uncounted` or `call_uncounted` line.
- **The gateway answers 20 requests at once** on a stage (`reservedConcurrency` in `infra/gateway.ts`, which says why 20), listing Tools among them. Past that Lambda answers a bare 429, before any of this code. It's reserved from the AWS account's own limit, so the deploy fails if fewer than 100 would be left for everything else.

## Connections

A User's **Connections** are Auth0's grants to External agents for the gateway ([ADR 0102](../../docs/adr/0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)). `src/connections.ts` finds and ends them, for any package with a Management API client granted its `connectionScopes`, and is the one place that says which grants count: the User's, for this gateway's exact address. Auth0 filters by both, and each grant it answers with is checked again before anything is deleted. Never use Auth0's `DELETE /api/v2/grants?user_id=`, which deletes every grant the User has. Ending all of a User's gives up after 5 seconds, as a failure: the block or Email change it follows has been done by then, and mustn't look failed because Auth0 stalled.

`src/external-agents.ts` is the approved list: the deploy imports each one into Auth0 from it, and Settings names Connections by it.

## Running it locally

It needs no Auth0 tenant, no AWS and no `sst dev`: the stub ([`@poc/stub`](../stub/README.md)) signs you in, and the local OpenFGA's `dev` store says who may call a Tool. Calls are counted in DynamoDB Local, and `POC_MAINTENANCE` puts it under [Maintenance](../../docs/development/maintenance.md#maintenance-locally).

```sh
npm run fga:dev
npm run fga:external-agents -- --local add sannevisser@recipher.co.uk
npm run dev -w @poc/gateway
```

It lists no Tools: the Apps under `sst dev` take only the dev tenant's tokens, not the stub's. The [e2e suite](../e2e/README.md#the-mcp-gateway) is where the gateway, the Apps and the stub meet, with no tenant either.

This serves the gateway at `http://localhost:5184/mcp` and the stub at `https://localhost:5185`, with two seeded Owners to sign in as. The stub's certificate is made in `packages/gateway/.certificate/`, and an MCP client has to trust it. To connect Claude Code, from the repo's root:

```sh
claude mcp add --transport http --client-id claude-code --callback-port 8976 poc-local http://localhost:5184/mcp
NODE_EXTRA_CA_CERTS="$PWD/packages/gateway/.certificate/cert.pem" claude
```

Then run `/mcp`, choose `poc-local` and sign in. Your browser warns about the certificate once. The stub forgets every Connection when it stops. `claude mcp remove poc-local` takes it out again.

Claude Code can connect only here: on `qa` it isn't an approved External agent ([ADR 0102](../../docs/adr/0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)).

`qa`'s setup, and connecting Claude to it, are in [`docs/development/external-agents.md`](../../docs/development/external-agents.md#a-stages-external-agents). No personal stage has a gateway.

## Tests

`frontDoor()` (`src/testing.ts`) is the harness for the gateway's HTTP front door: the gateway with everything behind it faked, and an MCP client from the SDK, in either protocol version, in front. Its Auth0 signs real tokens, and an App's real check can be run on a credential an App was sent. Test there rather than inside. `src/call-limit.test.ts` counts in DynamoDB Local instead, so `npm test` needs Docker here. `src/local-stub.test.ts` signs a client in through the stub, over HTTP, from the gateway's address alone, and has the stub swap its token.
