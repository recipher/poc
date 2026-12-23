# Apps offer the Assistant Tools over plain HTTP, asked for at run time

The **Assistant** answers from the Apps' records through **Tools**, each one thing an **App** offers it to look up or do as the **User**. The Shell's server runs every tool call itself: the model only asks for one, through Bedrock's ConverseStream, which has tool use but no MCP. So what carries a call between the Shell and an App is ours to choose, and so is where the list of Tools lives.

**Tools travel over plain HTTP, from two endpoints in each App**, at its own origin: `GET /tools` lists its Tools and `POST /tools/<name>` runs one. Both take only the credential ([0091](./0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)). `@poc/tools` holds both sides: the function that defines a Tool and the two route handlers for an App, and the client for the Shell.

**A Tool is a plain object in MCP's shape**: a name, a description, input and output schemas, whether it reads or acts, and a function. It knows nothing of how it's reached, so MCP can be added later as one more route per App. (_Amended by [0101](./0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md): MCP is to come as one gateway in front of these endpoints, not a route per App._)

**The Shell asks for the Tools at run time and has none built in.** At the start of each reply it asks every App flagged `tools: true` in `@poc/chrome`'s `apps` list, all at once, waits 3 seconds at most, and keeps each list in its server for about 5 minutes. An App that doesn't answer keeps its last known list, and one with no known list is left out of that reply. Its answer is still waited for behind the reply, for a bounded time, and kept for the next. A flagged App that serves no Tools counts as offering none, so the flag and the App's endpoints can ship in either order.

**Every User is offered the same list**, in a fixed order, fixed for the length of a reply, each name prefixed with its App's slug (`worker_find_workers`) so no App can take another's. (_Amended for the Assistant v2: the Shell has Tools of its own, built in, which it runs itself and offers after the Apps' under bare names, `open_page` the first. Those names are reserved: an App's Tool whose prefixed name is one of them is dropped and logged, so no App can take the Shell's either._) The Apps do the refusing: each tool endpoint asks FGA as the User. The Shell drops and logs a malformed Tool, or one whose name passes Bedrock's 64 characters with its prefix, and keeps the rest.

**Bedrock's strict mode is off.** Any App's deploy can change the list, and a new strict schema can take Bedrock up to about 90 seconds to compile, against a reply's 108. The App checks a call's input anyway, and the model can correct a refusal.

**Only the envelope joins the Shell–App contract** ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)), additively: the two paths, the credential's header, the listing's shape, a run's request and answers. The Tools themselves are outside it. An App adds, renames or drops one by itself, with its own deploy.

## Considered Options

- **MCP now**: a standard, and what an outside client would speak. But its SDK is 446 KB in five Apps, three of them with their own lockfiles; the protocol broke compatibility this year; and there is one caller, which we control. MCP would spare none of the work an outside client needs anyway: public endpoints, OAuth, consent and limits on abuse.
- **A list of Tools built into the Shell**: typed on both sides. But each change to a Tool would need a platform change, a re-vendor in an External App and two deploys in order, and the Shell's copy could disagree with the App that's deployed.
- **A list per User**, of only the Tools they may use: hides what a User can't use. But it asks FGA before every reply, splits the prompt cache between Users, and needs an exception for an App whose Tools are open to Users who can't view it.
- **Strict mode on**: the model's input always fits the schema. But see above: the wait falls on whichever User replies first after any App's deploy.

## Consequences

- Adding a Tool is one file in its App and that App's deploy. Admitting another App's Tools is the `tools: true` line in the platform, and `@poc/tools`, two thin routes and its Tools in the App.
- The envelope is home-made, and may slowly grow into what MCP already is. Keeping a Tool free of its transport is what keeps the way to MCP open.
- The model is shown Tools the User may not use, and learns of it only from the App's refusal, which the Assistant then says plainly.
- A list up to 5 minutes old may name a Tool that has gone. That call gets a 404, the reply carries on without it, and the Shell asks that App again for the next reply.
- Changing any App's list empties the whole prompt cache, for every User, since the Tools come first in what Bedrock caches.
- The first reply after a Shell server starts waits on the Apps' lists, up to 3 seconds.
- An App slower than that to list its Tools, as a cold one is, is left out of one reply and not of the next.
- A Tool's input reaches the App unchecked by Bedrock, so each App's own check is the only one.
