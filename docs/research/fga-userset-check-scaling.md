# Does one Check over every record's userset stay fast on Auth0 FGA?

Research for [#323](https://github.com/recipher/poc/issues/323), part of the map [#309](https://github.com/recipher/poc/issues/309). Researched 2026-12-08 against the OpenFGA source at `main` (`63c3b72`, after v1.23.0), the OpenFGA changelog, OpenFGA and Auth0 blog posts, and the Auth0 FGA docs at `docs.fga.dev`. The model is ADR 0033's (on the `glossary/fga-authorization` branch). Latency figures come from a benchmark run locally against OpenFGA v1.23.0 on Postgres 17 in Docker.

## Answer

- **As written, ADR 0033's model takes OpenFGA's slow path.** `app#member: [account#owner, worker#owner, app#member]` refers to itself. That makes `app#member` a recursive relation in the weighted graph, which rules out the fast `weight2` strategy. It also rules out the `recursive` fast path, because the other usersets are weight 2. So Check falls to the `default` strategy. That strategy reads every userset tuple on `app:account#member` and **dispatches one sub-Check, with one datastore query, per record** (section 1).
- **Measured at 10k records** (section 3): that comes to 10,000 dispatches for `app:account` and about 20,000 for `app:worker`, because `app:account#member` is nested inside it. Latency was **about 150–210 ms per Check on local Postgres**, for every User who isn't an Administrator.
  - **Negative answers are the worst case**, and they are common: every Worker Owner's sidebar asks `can_view` on `app:account`, and the answer is no.
  - The cost grows linearly with the number of records.
- **On Auth0 FGA it's likely worse.** Each of those 10k–20k reads crosses Auth0's datastore and caches rather than a local socket. The responses Auth0 documents for overload are `throttled_timeout_error` ("timeout due to throttling on complex query", HTTP 422) and a deadline. Auth0 publishes no breadth, dispatch or timeout figures, so this is an inference, not a measured result (section 2).
- **Rate limit: one Check is one request.** Auth0 FGA counts Check and BatchCheck items, not internal dispatches: "Each check sent in the `checks` array of `BatchCheck` applies to the overall `Check` rate limit." Nothing says sub-problems count ([Subscription Plans](https://docs.fga.dev/subscription-plans)). The cost shows up as latency and throttling, not as rate-limit spend.
- **A small model change makes the same design fast.** Drop the self-reference (section 4, "model B"). Then each userset type is `weight2`-eligible, and Check intersects the User's own `account#owner` tuples with the `app` object's userset tuples in a single streamed query. Measured: **0 or 1 dispatches, 7–11 queries, 5–10 ms** at 10k, for positive and negative answers alike.
- **OpenFGA's experimental Check v2 (`weighted_graph_check`) also handles model A** (7–15 ms, mostly 7–12 queries). But it's opt-in on OpenFGA, and nothing says Auth0 FGA runs it, so don't rely on it.
- **Verdict: keep "one Check of `can_view` on an `app` object, kept true by userset tuples that never change", but not with `app#member` referring to itself.** Restructure it as in section 4. With that change it stays fast at 10k, and it scales with the number of records only as the length of a single streamed read. The counted `app#member@user` fallback (section 5) works, but it isn't needed.

## 1. How Check resolves `can_view` on `app:account` (OpenFGA source)

`can_view: member or administrator from platform` is a union. OpenFGA runs both branches concurrently and returns on the first `true`. An Administrator resolves through `platform` in a few queries: 3 dispatches, about 1 ms measured. `member` is a computed userset, so it is resolved without a dispatch (`checkComputedUserset`, `internal/graph/check.go`).

`member` is directly assignable only to usersets, so `checkDirect` calls `checkDirectUsersetTuples` (`internal/graph/check.go:649`). That function picks one strategy per userset type:

1. **`recursive`**: chosen when `TypeSystem.UsersetUseRecursiveResolver(app, member, user)` is true (`pkg/typesystem/typesystem.go:679`). That needs every non-recursive edge to be weight 1 for `user` ("catch all, everything has to be weight 1"). `account#owner` and `worker#owner` are usersets, so their edges from `app#member` are weight 2. **Not eligible.**
2. **`weight2`**: chosen per userset when `UsersetUseWeight2Resolver` is true (`typesystem.go:474`). That function returns false outright when the relation is recursive: `if node.IsPartOfTupleCycle() || len(node.GetRecursiveRelation()) > 0 { // ... we have to go through default resolver`. The `app#member` entry in the type restriction makes `app#member` recursive. **Not eligible, for any of the three usersets.**
3. **`default`**: whatever is left goes here (`remainingUsersetTypes`, `check.go:780`). `defaultUserset` (`internal/graph/default_resolver.go`), which the code itself calls "the slow path as it requires dispatch on all its children":
   - iterates every tuple from `ReadUsersetTuples(app:account, member)`;
   - for each one, dispatches `account:<id>#owner@user:<email>` as its own Check;
   - runs up to `resolveNodeBreadthLimit` dispatches at a time (default 10) and stops at the first `true`.

   A `false` has to try every record. `app:worker` adds `app:account#member` as one more userset, which re-enters the same 10k fan-out, so the work doubles.

Once eligible, `weight2` (`internal/graph/weight_two_resolver.go`) runs two streams:

- **Left:** `ReadStartingWithUser`, which gives the `account` objects whose `owner` is this User.
- **Right:** the `app:account#member` userset tuples, mapped to object IDs.

It intersects the two as they stream. If the left stream is empty (the User Owns nothing), it returns `false` almost at once. There are no per-record dispatches.

Since v1.11 a Thompson-sampling planner picks among the eligible strategies from observed latency (`internal/planner`; CHANGELOG [#2751](https://github.com/openfga/openfga/pull/2751)). For `weight2` it starts from a confident 20 ms prior, and for `default` from a weak 50 ms one. Auth0 says this planner is deployed to Auth0 FGA ([Auth0 blog, 2026-01-09](https://auth0.com/blog/self-tuning-strategy-planner-openfga/)). The planner only chooses among the strategies a model shape allows, so it can't rescue model A.

## 2. Limits a Check can hit

| Limit                                   | OpenFGA default                                                                        | Hit by model A at 10k?                                                             |
| --------------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `resolveNodeLimit` (depth)              | 25                                                                                     | No. Depth is about 2                                                               |
| `resolveNodeBreadthLimit` (concurrency) | 10                                                                                     | Yes: it sets the concurrency of the 10k dispatches, and so the latency             |
| `maxConcurrentReadsForCheck`            | unlimited (`math.MaxUint32`)                                                           | Not locally. A hosted service would cap it, and a cap serialises the reads further |
| Check dispatch throttling               | off. When on, it throttles each dispatch after 100 (`DefaultCheckDispatchThrottling*`) | Would trigger on every non-Administrator Check: 10k is far above 100               |
| Request timeout                         | 3 s (`DefaultRequestTimeout`)                                                          | Not locally (about 0.2 s). Possible on Auth0 under load or throttling              |

Values are from `pkg/server/config/config.go`. On Auth0 FGA, neither the plans page nor the Check API reference documents depth, breadth, dispatch or timeout limits. The Check reference lists `throttled_timeout_error` (HTTP 422, "Request timeout due to throttling on complex query") and `deadline_exceeded` ([Check API](https://docs.fga.dev/api/service/relationship-queries/check)). The Auth0 FGA latency guide says negative checks cost more than positive ones, and that latency depends on "how tuples are distributed" ([Latency tests](https://docs.fga.dev/best-practices/latency-tests)). Both points apply directly here.

**Rate limit and MAU.** Check and BatchCheck share a per-store limit of 20/s (Free Trial) or 500/s (Enterprise), counted per Check or per BatchCheck item ([Subscription Plans](https://docs.fga.dev/subscription-plans)). Internal dispatches aren't mentioned and don't count. MAU counts the `user` sent in the request, not the usersets resolved along the way.

## 3. Benchmark (OpenFGA v1.23.0, Postgres 17, local Docker)

Setup: 10,000 Accounts (owners `user:o<i>`) and 10,000 Workers (owners `user:w<i>`), each record with its `platform` tuple, the userset tuple of its App, and a Worker's `account` tuple. Each Check used `HIGHER_CONSISTENCY`, with OpenFGA's caches off by default. The table shows the median of 7 runs, with `dispatch_count` and `datastore_query_count` from OpenFGA's request log.

| Check `can_view`                                | Model A (ADR 0033) | A: dispatches / queries | Model B (section 4) | B: dispatches / queries | Fallback C (`app#member@user`) |
| ----------------------------------------------- | -----------------: | ----------------------: | ------------------: | ----------------------: | -----------------------------: |
| Account Owner of the last record, `app:account` |             159 ms |         10,000 / 10,003 |              9.6 ms |                   0 / 7 |                         0.9 ms |
| Worker Owner, `app:account` (**no**)            |             153 ms |         10,000 / 10,003 |              5.9 ms |                   0 / 7 |                         1.0 ms |
| Stranger, `app:account` (**no**)                |             149 ms |         10,000 / 10,003 |              6.6 ms |                   0 / 7 |                         1.1 ms |
| Worker Owner, `app:worker`                      |             191 ms |         20,001 / 20,004 |             10.1 ms |                  1 / 11 |                         0.6 ms |
| Account Owner, `app:worker`                     |             196 ms |         19,218 / 19,220 |             10.2 ms |                  1 / 11 |                         0.6 ms |
| Stranger, `app:worker` (**no**)                 |             205 ms |         20,001 / 20,004 |              6.3 ms |                  1 / 11 |                         0.6 ms |
| Administrator, `app:account`                    |             1.5 ms |                   3 / 6 |              1.4 ms |                   0 / 7 |                         0.6 ms |

- **At 100 records**, model A took about 3 ms: the cost grows with the record count.
- **With `--experimentals weighted_graph_check`**, model A ran at 7–15 ms with 7–12 queries. One run of "Worker Owner, `app:worker`" still did 10,011 queries (261 ms). The [OpenFGA blog (2026-07-21)](https://openfga.dev/blog/weighted-graph-upcoming-changes) says Check "can opt in with the `weighted_graph_check` experimental flag" and that no date is set for it to become the default. It doesn't say whether Auth0 FGA runs it.
- **Model B's positive case streams the right-hand userset tuples** until it finds a match. In the "last record" case that was 10,002 items, but in one paged query. That stays cheap far past 10k, though it does grow with the record count.
- **These are local numbers, the network excluded.** On Auth0 FGA, add the round trip from `eu-west-2` to `eu-west-1` or `eu-central-1`. Model A's per-read cost on hosted infrastructure is unmeasured, and that is exactly what makes it risky there.

## 4. The fix: keep usersets, drop the self-reference ("model B")

Hold the Owners' usersets in their own relation, and let `app:worker` point at that relation on `app:account` instead of at `member`:

```fga
type app
  relations
    define platform: [platform]
    define owner_member: [account#owner, worker#owner]
    define member: [app#owner_member] or owner_member
    define creator: [app#owner_member]
    define can_view: member or administrator from platform
    define can_create: creator or administrator from platform
```

Tuples, all written once and never changed:

- `app:account#owner_member@account:<id>#owner` and `app:worker#owner_member@worker:<id>#owner`, one per record;
- `app:worker#member@app:account#owner_member`;
- `app:worker#creator@app:account#owner_member`.

Semantics are unchanged: an Account Owner whose Accounts have no Workers still sees, and may add to, the Worker App. Nothing refers to itself, so:

- `owner_member`'s two usersets (`account#owner` and `worker#owner`, both weight 1) are each `weight2`-eligible;
- the single `app#owner_member` tuple on `app:worker` takes the default path, but that is one dispatch.

Measured results are in section 3. **Avoid any self-reference, or any `X from <app>` back into `app`, in the relations that the "sees any" Check resolves.** Either one makes the relation recursive and brings back the fan-out. Add a `fga model test` case for each kind of User, as ADR 0033 already plans.

## 5. The fallback, confirmed: a counted `app#member@user` tuple

If the model stays as written, or Auth0 FGA turns out to behave differently, the fallback works as ADR 0033 describes it: `member: [user]` (or `[user, app#member]` for the Worker App) with a tuple per User, kept by the tuple writer.

- **Check cost:** one direct tuple read. Measured 0.6–1.1 ms with 0 dispatches, whatever the record count.
- **Keeping it true:** when ownership changes (record created, Owner changed, Email changed), the writer must answer "does this User still Own any Account (or Worker)?":
  - **Read** with a type-only object: `{ user: "user:<email>", relation: "owner", object: "account:" }`. The Read API allows this: "`tuple_key.user` is mandatory if `tuple_key.object` is a type only". `page_size` is at most 100 ([Read API](https://docs.fga.dev/api/service/relationship-tuples/read)). One page with `page_size: 1` answers "any?", so it doesn't need a full count.
  - Use `HIGHER_CONSISTENCY`, because the default cache can be up to about 20 s stale ([Consistency modes](https://docs.fga.dev/writing-data/consistency-modes)).
  - Then write or delete `app:account#member@user:<email>` in the same Write as the ownership change, if possible, so the two can't drift.
- **Its costs**, as ADR 0033 notes: a Read on every change of Owner, and a missed or reordered Event leaves it wrong. Reads are limited to 25/s (Free Trial) or 100/s (Enterprise) per store ([Subscription Plans](https://docs.fga.dev/subscription-plans)), and Writes count per tuple. Both are far above our rate of ownership changes.
- **Model B avoids all of that** at about 5–10 ms per Check, so the fallback is needed only if Auth0 FGA can't run model B's `weight2` path. Check that on `qa` by reading the `fga-query-duration-ms` response header ([Latency tests](https://docs.fga.dev/best-practices/latency-tests)).

## Sources

- OpenFGA source, `github.com/openfga/openfga` at `63c3b72`:
  - `internal/graph/check.go` (`checkDirect`, `checkDirectUsersetTuples`)
  - `internal/graph/default_resolver.go`
  - `internal/graph/weight_two_resolver.go`
  - `internal/graph/recursive_resolver.go`
  - `internal/graph/dispatch_throttling_check_resolver.go`
  - `pkg/typesystem/typesystem.go` (`UsersetUseWeight2Resolver`, `UsersetUseRecursiveResolver`)
  - `pkg/server/config/config.go` (defaults)
  - `pkg/server/check.go` (the `dispatch_count` and `datastore_query_count` logging)
- OpenFGA `CHANGELOG.md`: planner [#2751](https://github.com/openfga/openfga/pull/2751), weight2 for several usersets [#2684](https://github.com/openfga/openfga/pull/2684), fast paths promoted [#2609](https://github.com/openfga/openfga/pull/2609), recursive userset fast path [#2236](https://github.com/openfga/openfga/pull/2236), `weighted_graph_check` entries (v1.14–v1.23)
- OpenFGA blog: [Weighted graph: upcoming changes](https://openfga.dev/blog/weighted-graph-upcoming-changes) (2026-07-21)
- Auth0 blog: [Self-tuning strategy planner for OpenFGA](https://auth0.com/blog/self-tuning-strategy-planner-openfga/) (2026-01-09)
- Auth0 FGA docs: [Subscription Plans](https://docs.fga.dev/subscription-plans), [Check API](https://docs.fga.dev/api/service/relationship-queries/check), [Read API](https://docs.fga.dev/api/service/relationship-tuples/read), [Latency tests](https://docs.fga.dev/best-practices/latency-tests), [Consistency modes](https://docs.fga.dev/writing-data/consistency-modes)
- Benchmark: `openfga/openfga:v1.23.0` and `postgres:17` in Docker, three model variants (A: ADR 0033, B: section 4, C: direct `member: [user]`), 10k Accounts and 10k Workers, 7 runs per case
