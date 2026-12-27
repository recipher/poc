# An App can share another App's viewers through a fixed tuple

Time is an **External App** for exactly the **Users** who may see the Worker App: a **Worker** themself, an **Account Owner**, a **Workforce manager** or an **Administrator**, but not a **Payroll manager**. So **`app` gains a `viewers_of` relation, and `can_view` on an App includes `can_view` from the App it names. One fixed tuple, `app:time#viewers_of@app:worker`, is written with the model, and Time's viewers stay Worker's viewers with no tuples per User.**

```fga
type app
  relations
    define viewers_of: [app]   # on app:time: the Worker App, whose viewers view Time
    define can_view: member or member from viewer_app or account_member or payroll_manager or workforce_manager or can_view from viewers_of or administrator from platform
```

Inside Time, a User sees the Workers they may view in Worker: Time asks `can_view` on `worker:<id>` and ListObjects for `can_view` on `worker`, as Worker does, and caches each User's list in its own database ([0035](./0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)). Time's receiver clears those cached lists from Worker's and Account's **Events**, as Worker's drain and receiver clear Worker's own. `fga model test` asserts that `can_view` on `app:time` and on `app:worker` give the same answer for each kind of User.

## Considered Options

- **Per-User relations on `app:time`, written by Worker and Account** alongside `app:worker#member` and `#workforce_manager` ([0062](./0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)): Time would cost two drains and a reconcile, and keep duplicate tuples that always say what Worker's say.
- **`viewer_app` or `account_app`**: both pass on only `member`, so Workforce managers would be left out, and `account_app` would also grant `can_create`.
- **Time gating on `can_view` on `app:worker`**: every App's gate and the sidebar's `visibleApps()` ask about `app:<slug>` ([0036](./0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)), so Time needs an object of its own.

## Consequences

- Time needs only a read-only FGA client and no tuple outbox. The fixed tuple belongs to no record, so the deploy writes it with the model ([0034](./0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)).
- _Superseded in part by [0110](./0110-payroll-provider-members-are-kept-by-entities-lapse-unless-renewed-and-see-what-their-provider-runs.md): `viewers_of` passes on `shared_view`, not `can_view`, so that **Payroll provider members** see Entities and not Track. Nobody else's answer changes._
- A change to who views the Worker App also changes who views Time. Giving Time a different audience later means dropping the fixed tuple and giving Time relations of its own.
- `viewers_of`, `can_view` on `worker:<id>` and ListObjects on `worker` join the External App contract, so renaming any of them goes by expand and contract ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)).
- Time's cached lists miss a change that publishes no Event, such as a drain the sweep later repairs or a hand edit in FGA. They catch up within the 5-minute expiry.
