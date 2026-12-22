# The token swap trial

**Throwaway: this branch is never merged.** It answers one question for [ADR 0101](../../docs/adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md): can a server swap Claude's token at Auth0 for one the Apps accept, still naming the User? The ticket is [#1102](https://github.com/recipher/poc/issues/1102).

- `setup.ts` makes the Auth0 pieces on the dev tenant, and removes them.
- `server.ts` is an MCP server with one tool, `check_token_swap`, which makes the swap and reports PASS or FAIL for each thing that must hold. It never shows or logs a token.

Both have run only against a fake Auth0, never a real tenant.

## Before you start

`up` changes three things every developer on the dev tenant shares, so tell them first:

- the Resource Parameter Compatibility Profile goes on
- Client ID Metadata Documents are advertised
- the `Global` connection opens to third-party clients

It also adds a post-login Action, which runs at everyone's sign-in but does nothing unless the token is for the trial. `down` puts all of it back.

## Set up

Needs Node 24.

1. In this directory: `npm ci`
2. Start a tunnel to port 8787 and leave it running for the whole trial. A new address means `down` and `up` again. For example: `cloudflared tunnel --url http://localhost:8787`
3. In the Auth0 dashboard, on the **dev** tenant, copy a token from Applications > APIs > Auth0 Management API > API Explorer. It's a powerful secret, good for a day by default. Read it in without it reaching your shell's history:

   ```sh
   read -rs AUTH0_MGMT_TOKEN && export AUTH0_MGMT_TOKEN
   ```

4. See what the tenant has now. This changes nothing: `npm run setup -- look`
5. Make the pieces. The path matters, and the address must be exactly what you'll enter in Claude:

   ```sh
   npm run setup -- up --tenant <dev tenant>.auth0.com --url https://<tunnel>/mcp
   ```

6. Check that you can still sign in to the product as usual.
7. Start the server: `npm run server`

If `up` stops partway, run `down` before trying again.

## Run the trial

1. In Claude on the web, add a custom connector with the same address and connect it. Sign in as a User of your own, since step 5 blocks them. Note what the consent screen says.
2. Ask Claude to "check the token swap". Every line should read PASS. Repeat on desktop and mobile.
3. **Signing out:** sign out of the product, wait over 10 minutes and ask again. It should work without signing in, with a later `issued` time.
4. **Disconnecting:** `npm run setup -- disconnect <email> --tenant <dev tenant>.auth0.com` deletes the User's grant (`grants <email>` lists them). Calls should stop within 10 minutes.
5. **Blocking:** connect again, block the User in the Auth0 dashboard, and calls should stop within 10 minutes. Unblock them afterwards. This blocks them for every developer.
6. **Lifetimes:** `up` prints the 30 and 90 days as Auth0 holds them. To see them enforced, run `down`, then `up` with `--short`, and connect again: tokens last 1 minute, an unused Connection 5 minutes and any Connection 20.

Put the results in a comment on #1102. For the plan's limit on swaps, start from the `swap rate limit headers` line.

## If Claude can't sign in

- **"Unknown client"**: if Auth0's metadata lists `private_key_jwt`, Claude may identify itself by a second document, whose address ends in `/confidential_client`. Find the `client_id` it sent in the sign-in address or the tenant's logs, then run `down`, and `up` with `--client <that address>`. Auth0 documents this kind of client as Enterprise only, so needing it is a finding in itself.
- **Active Rules**: any on the tenant stop third-party sign-ins. `look` lists them.
- **`401` lines in the server's output** say why a token was refused.

## Clean up

```sh
npm run setup -- down --tenant <dev tenant>.auth0.com
```

Then remove the connector in Claude and stop the tunnel. If a step fails, `down` says which and can be run again. `.trial-state.json` is how it knows what to undo, so don't delete it. It holds a client secret, and it's gitignored.
