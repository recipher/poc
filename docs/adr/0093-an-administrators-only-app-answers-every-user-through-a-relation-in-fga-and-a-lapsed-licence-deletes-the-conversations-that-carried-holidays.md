# An Administrators-only App answers every User through a relation in FGA, and a lapsed licence deletes the Conversations that carried Holidays' data

Only **Administrators** see the Holidays **App** ([0036](./0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)): its gate asks `can_view` on `app:holidays` before any loader or action runs. But every **User** should be able to ask the **Assistant** "When is the next public holiday in Colombia?", and the Assistant answers from Holidays' own **Tool**, as that User ([0092](./0092-apps-offer-the-assistant-tools-over-plain-http-asked-for-at-run-time.md)). So something has to let a User who can't view Holidays use its Tools, and nothing else of it.

**FGA says who may use an App's Tools, through a relation of its own.** Every tool endpoint, in every App, asks `can_use_tools` on `app:<slug>` in place of `can_view`, by the one gate in `@poc/tools`. Whoever holds `can_view` holds it, and so does a `tool_user`, a relation that accepts only every User at once:

```fga
define tool_user: [user:*]
define can_use_tools: can_view or tool_user
```

**One fixed tuple makes every User a `tool_user` of Holidays**: `user:*` as `tool_user` on `app:holidays`, beside the model's other fixed tuples in `@poc/fga`, which every deploy writes. It's the model's first wildcard. Everyone means every User, one who sees no other App included. The endpoint takes only a credential that proves a User: the Shell's ([0091](./0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)) or the MCP gateway's ([0101](./0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)). So nobody reaches it without having signed in.

**`can_view` is untouched**, so nothing else of Holidays opens: its navigation entry, its pages, their data and their actions stay Administrators only, behind the same App gate. Holidays' code holds no exception: its root middleware runs for a tool endpoint as for a page, with the tool gate in the App gate's place, as in every App.

**What the Tool gives is less than the pages show.** `find_holidays` returns each Holiday's name, date, Observed date and where it applies, and which years Holidays holds for the Country. It never returns whether a Holiday was Added or Corrected, anything Removed or Dropped, what Sync last said, HolidayAPI's ids, History or Syncs. A Holiday carries a link only for a User who holds `can_view` on Holidays, since nobody else could open it.

## The licence

**Showing Holidays to every User is accepted as within HolidayAPI's terms** (last updated 26 December 2022), read as written and not as legal advice. They say nothing on display to end users, attribution, processors or AI, and Users who aren't Administrators already see Holidays on an Account's Holidays tab, in Time's calendars and in Entities' Schedules.

**The purge must reach Conversations.** The terms say: "If a subscription [is] not renewed, you agree to purge any and all data obtained from the Service." A reply that quotes Holidays sits in its Conversation, with the tool calls it came from, where Holidays' own purge ([0030](./0030-a-lapsed-holidayapi-licence-is-purged-by-a-script-that-deletes-history.md)) can't find it. So a Tool whose results carry Holidays' data declares it (`carriesHolidays`: `find_holidays`, and any other App's Tool that reads Holidays from its Copy), the Shell marks each stored tool call of such a Tool, and a second hand-run script, the platform's `npm run licence-lapsed`, deletes the whole of every Conversation holding a marked call. It's a step of Holidays' "Licence lapsed" runbook, run after the purge has reached the Copies, so no reply can read HolidayAPI's Holidays again from what's left.

## Considered Options

- **Holidays' tool routes skipping its gate**, needing only a signed-in User: one line. But it's a permission rule in one App's code, where FGA is the only source of what a User may see and do ([0033](./0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)), and the next App to open its Tools would need its own.
- **Answering from another App's Copy** of Holidays, which more Users may read: the App that owns a record answers for it, and each Copy holds only the Country-years that App needs.
- **Giving every User `can_view` on Holidays** and hiding its pages some other way: the gate, the navigation and the Inbox's folder all read `can_view`.
- **A tuple per User**: something would have to write one for each new User, and remove none.

## Consequences

- Another App can open its Tools to every User later with one more fixed tuple and no code change.
- The model has a wildcard now. `tool_user` accepts nothing else, and `can_use_tools` is asked only by tool endpoints, so the wildcard can't reach a page.
- A User who isn't an Administrator can read, through the Assistant, every Holiday that isn't Removed or Dropped, for any Country: more than their Account's Holidays tab shows.
- The tuple is written by the platform's deploy, so a stage's platform deploys before Holidays' Tools answer everyone there: until then they answer Administrators alone.
- A lapsed licence deletes whole Conversations, not only the replies that quoted Holidays, and over-deletes on purpose: a marked call counts whatever it came to.
- Deleted Conversations stay in the table's point-in-time recovery for a while after, which nothing can shorten: [the runbook](../../packages/assistant/README.md#licence-lapsed) says how long.
