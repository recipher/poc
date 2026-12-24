# External agents (MCP gateway)

## A stage's External agents

Only `qa` has the MCP gateway ([ADR 0101](../adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)), at `https://mcp.poc.qa.testglobal.net/mcp`. Every other stage shares the dev tenant, which can hold only one import of Claude, and runs the gateway against the stub ([`@poc/gateway`'s README](../../packages/gateway/README.md#running-it-locally)).

The deploy makes nearly all of its Auth0 setup (`infra/gateway-auth.ts`): the gateway's API and client, the internal API that stands for the Apps' tool endpoints, their grants, the Action that adds the User's email to those two APIs' tokens, Claude's import with its grant and lifetimes, and the two tenant settings. One step is by hand, since `infra/` doesn't own the `Global` connection and declaring it would take over all its settings. Do this once, in order:

1. **Give the deploying client its scopes** for APIs and Actions ([its scopes](auth0.md#the-deploying-clients-scopes)).
2. **Check there are no active Rules** on the tenant (Auth Pipeline, Rules). Auth0 fails every sign-in to an imported client while there's one. The tenant [is shared](auth0.md#qas-tenant-is-shared), so ask its owners to keep them off, and tell them what this deploy changes.
3. **Deploy.** If it stops at `ClaudeClient` with `CIMD registration failed`, look in the tenant's Settings, Advanced, for Client ID Metadata Document Registration: Auth0 has it as Early Access, and the tenant may need it turned on by Auth0. Leave Dynamic CIMD Registration off, or any External agent could register itself.
4. **By hand: open the database connection to third-party clients.** In the dashboard, on `qa`'s tenant: Authentication, Database, `Global`, Settings, Advanced, turn on Promote Connection to Domain Level, and save. Without it Claude's sign-in finds no connection to use. It opens the connection to every third-party client on the tenant, other teams' included. Claude should be the only one: check for others first.
5. **Check discovery**, before opening Claude:

   ```sh
   curl -si -X POST https://mcp.poc.qa.testglobal.net/mcp
   curl -s https://mcp.poc.qa.testglobal.net/.well-known/oauth-protected-resource/mcp
   curl -s https://auth.poc.qa.testglobal.net/.well-known/oauth-authorization-server
   ```

   - The first is a 401 with a `www-authenticate` header holding `resource_metadata="https://mcp.poc.qa.testglobal.net/.well-known/oauth-protected-resource/mcp"` and `scope="read:tools"`, and no `x-amzn-remapped-www-authenticate`.
   - The second has `"resource":"https://mcp.poc.qa.testglobal.net/mcp"` and `"authorization_servers":["https://auth.poc.qa.testglobal.net/"]`.
   - The third has that same address as its `issuer`, and `"client_id_metadata_document_supported":true`.

6. **Connect Claude on the web**, as a User of `qa` without MFA and with a verified email (another team's login Action, `verify_email`, signs out anyone without one):
   1. At `https://claude.ai/customize/connectors`, choose Add, then Add custom connector. (On a Team or Enterprise plan an Owner adds it, in Organization settings, Connectors, and then each person connects.)
   2. Enter `https://mcp.poc.qa.testglobal.net/mcp` exactly, and continue. The sign-in method Claude finds is OAuth. Leave the choice of an OAuth client of your own alone.
   3. Add it, and choose Connect. The browser goes to `auth.poc.qa.testglobal.net`: sign in with the usual email and password.
   4. Read the consent screen. It should name Claude and say plainly that it can read. If the words for the permission aren't clear, add `flags: { useScopeDescriptionsForConsent: true }` to `gatewayTenantSettings`, which shows the permission's description instead, on every API of the tenant.
   5. Accept. Claude shows the connector as connected, with a tool for each lookup the Apps offer.

7. **Check what Auth0 made.** In the dashboard, under User Management, Users, the User, Authorized Applications lists Claude. In Monitoring, Logs, the sign-in and the token exchange are for the imported client.

8. **List the first Users** ([below](#who-may-use-external-agents)). Until then every call is refused, though anyone can connect.

9. **Ask Claude about a Worker and an Account**, as one of them. The answers have full links into the Shell. For each call the gateway's log has a `tool_call` line with its outcome, and a `token_swap` line where it swapped a token.

**If discovery or sign-in fails at the custom domain, stop: [ADR 0101](../adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md) rests on it and must be reopened.** First rule out:

- **Unknown client.** Claude may identify itself by its other document, whose address ends in `/confidential_client`, since Auth0's metadata lists `private_key_jwt`. The sign-in address's `client_id` and the tenant's logs show which it sent.
- **A 401 after signing in.** The gateway's log has a line of JSON for each refused token, with the reason: `claims` means the issuer or audience differs from the metadata's, and `scope` that the grant or the consent lacks `read:tools`.
- **Calls refused as unconfirmed by the sign-in.** The log's `token_swap` line has Auth0's status and code for the failed swap; the tenant's Logs say more.
- **Calls that aren't being counted.** A `call_uncounted` line has the AWS error's name: the call ran, but [the limit](../../packages/gateway/README.md#the-limits) isn't holding.
- **An App that isn't answering.** Its own log says why it refused the credential. An External App must be re-vendored, and deployed since the platform first published the gateway's parameters.
- **Service not found.** The address entered isn't the gateway API's identifier, letter for letter.

## Who may use External agents

Anyone can connect, but the gateway refuses each call unless FGA says the User may use External agents ([ADR 0102](../adr/0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)). A script keeps the list, by the email each signs in with. There's no screen for it, and an Administrator isn't on it unless added.

```sh
npm run fga:external-agents -- --stage qa list
npm run fga:external-agents -- --stage qa add ada@example.com bob@example.com
npm run fga:external-agents -- --stage qa remove bob@example.com
```

- **It runs itself through `sst shell --stage <stage>`**, as the `deploy` client, as `fga:administrator` does. The stage must have been deployed with the relation in its model. `--local`, in place of `--stage`, is your own `dev` store, once `npm run fga:dev` has run.
- **Removing someone stops their calls** within the seconds FGA may cache its last answer. It doesn't end their Connection, which works again if they're added back in time.
- **To open it to every User**, `add everyone`. It writes one tuple, `platform:poc#external_agent_user@user:*`, and needs no code or deploy. `remove everyone` goes back to those listed. While everyone may, removing an email stops nothing, and the script says so.
- **The list is by email**, and an Email change doesn't move it: remove the old email and add the new one.
