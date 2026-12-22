# A Connection outlives the Session, only reads, and is kept by Auth0

A **User** lets an **External agent** use **Tools** as them through a **Connection** ([0101](./0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)). Everything else done as a User happens inside a **Session**, which signing out ends everywhere ([0005](./0005-sign-out-is-recorded-server-side-by-sid.md)). **A Connection is not part of any Session.** An External agent works when the User isn't in the product, and tying the two would disconnect it at every sign-out.

**What ends a Connection:**

- The User disconnects it in **Settings**, which ends it on every device using that External agent.
- It goes 30 days unused, or reaches 90 days.
- An **Administrator** blocks the User, or the User's **Email change** is confirmed. Either deletes their Connections, so unblocking someone brings none back.

**Auth0's grant is the Connection.** We keep no record beside it. So an ended Connection can't be renewed, but an access token already issued works until it expires, which is within 10 minutes.

**Who may use one is FGA's to say**, through a relation the gateway asks about on every call. It starts as a short list, kept by a script, and opens to every User with one fixed tuple, as Holidays' Tools did ([0093](./0093-an-administrators-only-app-answers-every-user-through-a-relation-in-fga-and-a-lapsed-licence-deletes-the-conversations-that-carried-holidays.md)). Taking someone off the list stops their calls at once but doesn't end their Connections, which work again if they're put back in time.

**Only approved External agents can connect**, each added to the tenant by hand. Claude on the web, desktop and mobile is the first. Claude Code is left out of the first release: it signs in through a random local port, which Auth0 may not accept.

**A Connection only reads.** The User consents to one permission, to read what they can already see. A Tool that acts rests on the **Shell**'s card and the User's Confirm ([0094](./0094-an-action-is-proposed-by-its-app-held-by-the-shell-and-done-once-on-the-users-confirm.md)), and an External agent has neither. When acting comes, it will be by a **Proposal** the User confirms on a page of the Shell's, under a separate permission, so no Connection gains it without fresh consent.

## Considered Options

- **Ending Connections at sign-out**: one rule for everything. But the User would reconnect each External agent after every sign-out, and whenever Auth0's session expired.
- **A record of our own, checked on every call**: Disconnect would take effect at once, and Settings could show when each Connection was last used. But it's a second source of truth beside Auth0's grant, and another read on every call, to save at most 10 minutes.
- **Acting on the External agent's own approval prompt**: `request_leave` would work from the start. But we can't check that the prompt was shown, or what it said, and a User can turn it off.
- **A permission for each App**: finer consent. But FGA already limits every call to what the User may see, and each new App would need every User to consent again.
- **Any MCP client**: nothing to approve. But a lookalike could ask for a User's consent, and we'd have no say in where Workers' data goes.

## Consequences

- Signing out no longer ends everything done as the User. Settings is where they see and end what's left.
- Blocking a User stops their External agents within 10 minutes, sooner than it stops a Session already open, which can last up to an hour.
- A User who isn't on the list can still finish connecting, since only the gateway asks FGA. Every call is then refused, saying why.
- Access and Settings must each be able to delete a User's grants in Auth0.
