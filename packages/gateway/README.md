# @poc/gateway

The MCP gateway: the one address a **User** gives an **External agent**, such as Claude, to use the Apps' **Tools** as them ([ADR 0101](../../docs/adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)). It isn't an App: it has no pages, no navigation entry and no Session cookie, and the Shell doesn't frame it. It offers an empty list of Tools.

## How it answers

`createGateway` (`src/gateway.ts`) is a function from an HTTP request to its response, and keeps no state between them. `src/lambda.ts` serves it on a stage and `src/local.ts` on your machine.

- **The address has a path**, `/mcp`, and is the same string everywhere: what a User enters, the resource in the metadata, and the audience Auth0 puts in the token. A difference of one slash makes every token another audience's.
- **Discovery.** Without a good token, the answer is a 401 whose `WWW-Authenticate` names the protected-resource metadata and the permission, `read:tools`. The metadata names Auth0, and the External agent finds the rest from there. It never says why a token was refused: the log does.
- **The token** must be signed by Auth0, from this stage's issuer, meant for the gateway, unexpired, and have `read:tools`. When Auth0's keys can't be read the answer is a 503, not a 401, so nobody is asked to sign in again over an outage.
- **Who may call a Tool** is asked of FGA on every call, as the User whose email the token carries (`src/call-gate.ts`): `can_use_external_agents` on `platform:poc` ([ADR 0102](../../docs/adr/0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)). It comes before anything else in the `tools/call` handler, so every Tool is behind it. A User not on the list still connects and lists Tools, but each call is refused. FGA not answering, or a token with no email, refuses it too. Each is a tool error in plain words, never a protocol error, so the External agent can say why. Nothing is remembered between calls, so taking a User off the list stops them as soon as FGA's own cache lets go of its last answer (10 seconds locally). [Who may use External agents](../../docs/development.md#who-may-use-external-agents) has the script.
- **Both protocol versions**, 2026-07-28 and the ones before it, each request alone, through the MCP TypeScript SDK's `createMcpHandler`. It offers no subscriptions, which would hold a Lambda open to say that nothing had changed.
- **The log never holds a token**, or an error's message, which might quote a request: only what `LogLine` allows.

**On a deployed stage, Claude can't find the sign-in address yet.** Lambda renames `WWW-Authenticate` on its way out, so the 401 arrives without it. Putting it back takes a CloudFront response headers policy, an AWS resource the owner hasn't approved. The policy will set one fixed value on every answer, so keep `challenge` (`src/contract.ts`) the same for every refusal. Locally the header arrives as sent.

## Connections

A User's **Connections** are Auth0's grants to External agents for the gateway ([ADR 0102](../../docs/adr/0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)). `src/connections.ts` finds and ends them, for any package with a Management API client granted its `connectionScopes`, and is the one place that says which grants count: the User's, for this gateway's exact address. Auth0 filters by both, and each grant it answers with is checked again before anything is deleted. Never use Auth0's `DELETE /api/v2/grants?user_id=`, which deletes every grant the User has.

`src/external-agents.ts` is the approved list: the deploy imports each one into Auth0 from it, and Settings names Connections by it.

## Running it locally

It needs no Auth0 tenant, no AWS and no `sst dev`: the stub ([`@poc/stub`](../stub/README.md)) signs you in, and the local OpenFGA's `dev` store says who may call a Tool.

```sh
npm run fga:dev
npm run fga:external-agents -- --local add sannevisser@recipher.co.uk
npm run dev -w @poc/gateway
```

This serves the gateway at `http://localhost:5184/mcp` and the stub at `https://localhost:5185`, with two seeded Owners to sign in as. The stub's certificate is made in `packages/gateway/.certificate/`, and an MCP client has to trust it. To connect Claude Code, from the repo's root:

```sh
claude mcp add --transport http --client-id claude-code --callback-port 8976 poc-local http://localhost:5184/mcp
NODE_EXTRA_CA_CERTS="$PWD/packages/gateway/.certificate/cert.pem" claude
```

Then run `/mcp`, choose `poc-local` and sign in. Your browser warns about the certificate once. The stub forgets every Connection when it stops. `claude mcp remove poc-local` takes it out again.

Claude Code can connect only here: on `qa` it isn't an approved External agent ([ADR 0102](../../docs/adr/0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)).

`qa`'s setup, and connecting Claude to it, are in [`docs/development.md`](../../docs/development.md#a-stages-external-agents). No personal stage has a gateway.

## Tests

`src/testing.ts` is the harness for the gateway's HTTP front door: `frontDoor()` gives the gateway with a fake Auth0 that signs real tokens (`auth0.token({ … })` replaces any claim), a fake FGA (`fga.listed` is who may use External agents, `fga.down` an outage), what was logged, `request` for plain HTTP, and `connect(token, protocol)`, an MCP client from the SDK in either protocol version. Test there rather than inside. `src/local-stub.test.ts` signs a client in through the stub, over HTTP, from the gateway's address alone.
