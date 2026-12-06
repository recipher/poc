# Pages hear Nudges over Realtime, each App nudging its own

An open page should change when the **Worker** or **Account** it shows changes, whoever changed it, in any tab or **App**. Each App's server is a Lambda behind CloudFront, and none of them holds a connection open. So pages hear about changes over WebSockets from one SST `Realtime` per stage (AWS IoT Core). AWS holds the connections and fans out each message. Our code only publishes, and the browser only subscribes.

**A Nudge carries no data.** It is `{ kind, id }` (`kind` is `worker` or `account`), and the page that hears it revalidates its loaders. Loaders stay the only way data reaches a page, so the socket carries nothing private and nothing that needs authorising beyond a signed-in **User**. It also adds no second shape to keep compatible across deploys. A list revalidates on any Nudge of a kind it shows. A detail page revalidates only on its own `id`. Bursts coalesce: at most one revalidation runs and one waits. A hidden tab holds its revalidation until it's visible again. Every reconnect revalidates once, since nothing replays what was missed. So does the first connect, if it opens more than about 2 seconds after the page was rendered, so that a change made in that gap isn't missed. A form being edited is left as typed, and the last write still wins. The **User** who wrote also hears their own Nudge, which costs one extra revalidation.

**Each App nudges its own pages, after its own data has changed.** Each App has one topic, `poc/<stage>/<app>`.

- **Owning Apps** (Worker, Account) are nudged by a forwarder on the Bus. It turns each Worker or Account **Event** into a Nudge on the owning App's topic. An Event goes out only after its write commits ([0014](./0014-apps-share-data-by-events-into-copies.md)), so the owning App's pages refetch committed data.
- **Receivers** (Worker's Copy of Accounts, Home's Copies) are nudged by their `<App>Subscriber`, only when `applyToCopy` actually changed a row. A page never refetches before its **Copy** has caught up, and a duplicate or stale Event nudges nobody.

**Nudges are best effort.** A failed publish is logged and swallowed, never retried. A subscriber that threw would be retried against a Copy that's already up to date, which nudges nobody and only fills `<App>FailedEvents`. A lost Nudge leaves a page stale until the next change, reconnect or navigation.

**Only a signed-in User listens.** The App's server mints a token, signed with a per-stage secret and valid for about 15 minutes, only for a live **Session**. The authoriser grants subscribe on that App's topic alone, and publish on nothing. IoT drops each connection after an hour, and the page fetches a fresh token from its App to reconnect, which fails once the Session has ended. Roles don't gate it yet.

**The forwarder and the authoriser always run in AWS** (`dev: false`), even on a personal stage. So an **Isolated App** hears Nudges for its own records, which its writes already announce on the personal stage's real Bus, and `sst dev` being off doesn't break connecting. Isolation still receives no Events, so it hears no Nudges about its Copies.

## Considered Options

- **Server-sent events from the App's server**: a simpler protocol, but each open tab would hold a streaming Lambda, billed for wall-clock time, cut off at 15 minutes and by CloudFront's origin timeouts. Each Lambda would still need a fan-out channel to hear another's writes.
- **API Gateway WebSockets**: we would keep a table of connections and write the fan-out ourselves, which IoT Core already does.
- **Nudges that carry the record**: no refetch, but private data would cross the socket, a second shape would need to stay compatible, and authorisation would move out of loaders.
- **Nudging every page straight off the Event**: one path instead of two, but Home and Worker would sometimes refetch before their Copy had the change, and show the old data.
- **A topic per record**: precise, but each detail page would need its own subscription and the authoriser more grants. Filtering one App-wide topic in the browser is cheap.
- **Tagging each Nudge with the tab that wrote it**: saves the writer one revalidation, at the cost of threading an origin through every write and Event.

## Consequences

- Changing the forwarder or authoriser means redeploying the personal stage, not hot-reloading under `sst dev`.
- `npm test` and `npm run e2e` still need no AWS: unit tests use an in-memory publisher and a fake connection, and the e2e stub runs a local MQTT-over-WebSocket broker that doesn't authorise.
