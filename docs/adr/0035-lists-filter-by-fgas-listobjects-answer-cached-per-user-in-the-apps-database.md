# Lists filter by FGA's ListObjects answer, cached per User in the App's database

A **User** sees only the **Workers** and **Accounts** FGA says they may ([0033](./0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)), and an **App** applies FGA's answer to its own query, never a rule of its own. Worker's and Account's lists search, filter Archived records, count and page in SQL. ListObjects is the call that answers "which records may this User see?", but Auth0 FGA allows it only 10 times a minute per store on the Free Trial (20 a second on Enterprise), and its reads can be about 20 s stale. So **an Administrator's list runs unfiltered, and everyone else's is filtered by the ids ListObjects returns, cached per User in the App's database and cleared by the writes that change them.**

**Administrators skip the filter.** One Check of `platform:poc#administrator` decides, and the App runs its queries as before. Only Administrators' lists are large, so ListObjects only ever returns a few ids.

**Everyone else's ids filter the same query.** ListObjects for `can_view` on `worker` or `account` gives the ids, and the App adds `id = any($ids)` to its search, Archived filter, count and paging, which are otherwise unchanged. With exactly one id, Archived included, the App goes straight to that record, from the length of the list alone.

**The answer is cached in the App's database**, one row per User, relation and type, holding the ids and when they were fetched. It's a copy of FGA's answer, not a rule. These clear it:

- The App's tuple drain ([0034](./0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)) clears the rows of the emails it touches. A Worker's drain also clears the rows of the Owners of its Account before and after, from the Account Copy.
- The receiver of the other App's **Events** clears the rows of the Owners before and after the change. For example, an Account changing Owner clears Worker's rows for both.
- Every row expires after 5 minutes.

A miss asks with `HIGHER_CONSISTENCY`, so an Account Owner who adds a Worker sees it in the list at once. Misses are rare, so this costs little.

**A list fails closed.** If ListObjects is throttled or FGA can't be reached, the App serves a cached answer however stale, or otherwise shows an error with a retry, never a partial or unfiltered list. An answer as long as ListObjects' cap (10k on Auth0, 1k locally) may have been cut short without warning. It's logged and treated as the same error, since no Owner comes near it.

**The Account's Workers tab isn't filtered** once `can_view` on the Account passes. In the model, whoever may view an Account may view every one of its Workers: its Owner through `owner from account`, an Administrator through `platform`. `fga model test` asserts this, so a model change that broke it fails before the tab shows a Worker it shouldn't. (Since **Account roles**, a Payroll manager may view an Account but not its Workers, so the tab checks `can_view_workers` instead, and the test asserts that: see [0062](./0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md).) **The Worker form's Account choices** come from ListObjects for `can_add_worker` on `account`, cached the same way and intersected with the Accounts in the Copy that aren't Archived. Administrators get every one that isn't Archived.

## Considered Options

- **Searching the database, then BatchChecking what it finds**, as Auth0 suggests: paging and counts break when most rows are filtered out, and an Account Owner with 50 Workers among 10k would need every row checked.
- **Reading the User's tuples directly**: Read is cheaper than ListObjects, but the App would rebuild `owner from account` itself, which is a rule of its own.
- **ListObjects on every list request, uncached**: 10 a minute per store on the Free Trial wouldn't last a minute of `qa`.
- **Caching in memory or in the Session**: Lambda instances share no memory, and a Session cookie can't hold the ids.
- **Expiring the cache only on a timer**: an Account Owner wouldn't see the Worker they just added.

## Consequences

- A list costs one Check and, on a miss, one ListObjects. ListObjects is spent only on non-Administrators' misses.
- Each App gains a cache table, and its drain and receiver gain a step that clears it.
- A change made by an App that doesn't clear a cache (a hand edit in FGA, a reconcile) shows in lists within 5 minutes.
- The tab and the Worker's Account choices rely on what the model implies, so model tests guard them.
