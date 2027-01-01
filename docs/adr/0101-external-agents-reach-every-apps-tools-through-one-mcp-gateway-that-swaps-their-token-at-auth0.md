# External agents reach every App's Tools through one MCP gateway, which swaps their token at Auth0

A **User** should be able to use the **Apps**' **Tools** from an **External agent**, Claude first, by connecting once, not once for each App. The Tools are already plain objects in MCP's shape, which each App serves over plain HTTP and answers as the User ([0092](./0092-apps-offer-the-assistant-tools-over-plain-http-asked-for-at-run-time.md)). But an App takes only a credential carrying the ID token of a live **Session** in the **Shell** ([0091](./0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)), and an External agent has no Session.

**One gateway speaks MCP to External agents and the existing envelope to the Apps.** It gathers every App's list, offers it as one, and passes each call to its App. No App serves MCP, and one that adds a Tool adds it for the **Assistant** and External agents alike.

**The gateway is a package and hostname of its own**, not routes in the Shell. It takes public traffic with bearer tokens in place of cookies, so it scales, fails and is shut off apart from the Shell.

**Auth0 names the User and the gateway only addresses the call**, as in 0091. MCP forbids passing an External agent's token on, so:

1. The gateway checks that token: Auth0's, and meant for the gateway.
2. It swaps it at Auth0 (an on-behalf-of exchange) for an access token meant for the Apps' tool endpoints, which still names the User and carries their email.
3. For each call it signs an assertion, good for one minute and addressed to one App on one stage, carrying the swapped token. Its signing key is its own, not the Shell's.

The App checks both signatures and takes the User from Auth0's token alone. Then it asks FGA as that User, as it does for the Assistant. There's no `sid`, so there's no sign-out record to check ([0102](./0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)), and **Impersonation** never applies.

**External agents get the Assistant's Tools**, under the same names (`worker_find_workers`) and with the same results, but for three things the gateway does: it makes each Shell path a full address, leaves out every Tool that acts, and marks the rest read-only. The Shell's own Tools aren't among them.

**The App refuses to act for the gateway too**, so that it only reads doesn't rest on the gateway leaving Tools out. With the gateway's credential an App runs a Tool only if it says it reads. It refuses one that acts or doesn't say, and any `propose` or `do` step, before anything of the Tool runs. Which credential it is comes from the check that verified it, never from the call, and one that can't be told only reads. This sits in `@poc/tools`, so no App has code for it.

**The token swap is proved**, by a trial on the dev tenant before anything was built. Claude on the web, desktop and mobile signed a User in, and Auth0 swapped each token for one that named the same User and carried their email. Still unproved are sign-in through a custom Auth0 domain, as `qa` has, and a User with MFA.

## Considered Options

- **An MCP server in each App**: what 0092 left the way open for. But the User would connect to each App in turn, and every App would carry the protocol and its public endpoint.
- **Routes in the Shell's server**: no new deployable. But an External agent's traffic could then slow or stop the Shell, and a fault in either would reach the other.
- **The gateway signs an assertion naming the User itself**: no swap. But a compromised gateway could name anyone, an **Administrator** included, which is why 0091 rejected it for the Shell.
- **The gateway as the authorization server**, signing Users in as an ordinary web client and holding their Auth0 tokens: needs nothing special of Auth0. But it's the most code, and a store of long-lived secrets for every connected User.
- **Passing the External agent's token on to the Apps**: MCP forbids it, since a token meant for one server would then open others.

## Consequences

- This amends 0091: an App accepts a second kind of credential, from a second issuer with its own public key, and one that only reads. The change is additive, but every External App must re-vendor `@poc/auth` and deploy before its Tools reach External agents.
- This amends 0092: MCP arrives as one gateway, not as a route in each App, and the envelope now has two callers.
- A stage with the gateway needs an Auth0 Action again, to put the User's email in the token, since FGA knows a User by email ([0033](./0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)).
- A swap took 0.5 to 1.9 seconds in the trial, and Auth0 limits how often tokens may be swapped, by plan. So the gateway keeps a swapped token in memory, only for the token it was swapped from and never past either one's expiry. It still checks the External agent's token on every call. Without that cache a block would stop the very next call. With it, a block can take as long as that token has left, which is the 10 minutes [0102](./0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md) accepts.
- The Action that adds the email runs on every swap, not only at sign-in, so it must stay quick and call nothing outside.
- A compromised gateway can read as the Users whose tokens reach it, while those tokens last, and as nobody else. It can't act as them, since each App refuses that itself. An External App refuses it only once it's re-vendored with the version that does.
- The gateway asks FGA through a read-only client of its own, `gateway`, linked to it alone as `GatewayFga`, as the Inbox does ([0072](./0072-the-inbox-finds-an-apps-recipients-by-asking-fgas-listusers.md)). It's the one server that callers outside the product reach directly, so its credentials can be revoked or rotated without stopping every other permission check. It limits what has to be revoked, not what can be read. (_Added by #1118: it first shared the platform's `reader`._)
- Tool results go to the External agent's provider, where none of our controls reach. **Holidays**' data is included, treated like a User copying a page they may see. So a lapsed licence can't purge it there ([0093](./0093-an-administrators-only-app-answers-every-user-through-a-relation-in-fga-and-a-lapsed-licence-deletes-the-conversations-that-carried-holidays.md)). That was accepted as within HolidayAPI's terms, as showing Holidays to every User was. The gateway stores no results, and `carriesHolidays` lets it leave those Tools out.
- The **Daily limit** counts what the model costs, and here that isn't ours to pay. Calls are limited by rate instead, for each User.
- A Tool's description now has two kinds of reader, so it names neither the Assistant nor its card.
