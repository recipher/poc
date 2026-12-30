# FGA says what kind of Approver a User is, and Time says which step a request is at

An **Approval workflow** makes who may decide a request for **Leave** depend on that request's current **Approval step**, where until now one relation on the **Worker** answered it ([0071](./0071-time-asks-two-derived-relations-on-the-worker-and-nobody-decides-their-own-request.md)). **FGA keeps answering who a User is to a Worker, with one relation for each kind of approver a step may name, and Time works out which step the request is at.** Time still writes nothing to FGA:

```fga
type worker
  relations
    define can_approve_as_workforce_manager: (workforce_manager from account or owner from account) but not owner
    define can_approve_as_hr_manager: (hr_manager from account or owner from account) but not owner
    define can_approve_as_account_owner: owner from account but not owner
    define can_approve_as_hr_team: covered_by_hr but not owner
    define can_override_approval: administrator from platform but not owner
```

- **Who is FGA's.** That the **Account Owner** passes a step naming either **Account role**, and that nobody decides their own request, are in the model, so every Check, list and ListUsers answers them. Time has no rule about either, and [0033](./0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md) holds.
- **The request's state is Time's**: its current step, and who passed the earlier ones. A decision asks FGA afresh for the relations the current step names, any one of which will do. Its transaction then checks that the request is still at the step the User was shown, and that they passed no earlier one. They are compared by User id, which an **Email change** leaves alone.
- **What waits for a User** is up to four ListObjects answers, cached per User ([0035](./0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)), which Time joins to each request's current step in its own database.
- **Whom to tell** stays the Inbox's live question ([0072](./0072-the-inbox-finds-an-apps-recipients-by-asking-fgas-listusers.md)). Time's Event says which kinds the current step names and who passed the earlier ones, so the Inbox can ask ListUsers for those relations and leave those Users out.
- **The three relations of 0071 stay**, each gaining **HR managers**. `can_manage_time` is still seeing and managing a Worker's time, whichever step a request is at. `can_decide_time` no longer decides a request, but covers what else it did, such as recording and correcting. `account_approver` finds whom to tell of what has no steps.
- **An Approval override** asks `can_override_approval`, only when the User couldn't pass the step otherwise. It is the one exception to nobody passing two steps, never to nobody deciding their own request.
- **A step nobody can decide waits for an Administrator.** That is worked out only when someone is about to be told, at the step and at each reminder, by the Inbox: if ListUsers finds nobody once the Worker and those who passed are left out, it tells every Administrator. Time stores no mark of it, as a role given or removed would make one stale, and counts no such request as waiting for an Administrator.
- **Recording Leave passes steps, and doesn't go round them.** `can_decide_time` says who may record, correct and cancel, and the step's relations say whether recording also passes the first step. An Approver it doesn't name leaves the Leave **Requested** there; an **Administrator** it doesn't name overrides that one step, with a reason. Days gone are no exception.
- **Approval covers the days it was given for.** Cutting or cancelling needs no step. Adding or moving days starts a request again at its first step, and is refused on **Approved** Leave unless the corrector alone could pass every step the corrected Leave needs: the extra days are recorded as Leave of their own.
- **A request keeps a copy of the steps it started with**, conditions included, so changing the workflow, or archiving or restoring the Account, leaves open requests alone. It takes a fresh copy only when it starts again: when days are added or moved, or when its Worker moves to another Account or becomes Unallocated, as the earlier approvals came from people who answer for the old one.
- **The current step is worked out, never stored**: the first in that copy whose conditions the request now meets and that nobody has passed. So a cut or a **Recount** can make a step fall away, even the last, and the request is then **Approved** with nobody deciding; or make a skipped one apply, and the request goes back to it with its later approvals standing. **Approved** Leave stays so whatever a Recount does. A step passed stays passed when whoever passed it loses the role.
- **A decision counts only for the request the User was shown.** It is refused if the dates or counted days have changed since, even at the same step, as a request that gained days at its first step is still there.
- **The Inbox tells the Account's people first.** Each time a request reaches a step, or starts again, it tells those in the Worker's **Account** who may pass it; if there are none, the **HR team members** the step names; and if nobody may pass it, every Administrator. The **Worker** hears only the final outcome, a Recount's approval included, and those who passed earlier steps hear nothing more.
- **Reminders go to everyone who may pass the step**, the HR team included: after 3 calendar days at the step, then every 7 until it's decided, and once when the Leave is 2 days from starting. Time's daily job announces them ([0074](./0074-a-reminder-is-an-event-the-owning-apps-job-announces-once-marking-the-record-it-reminded.md)), one Event for each request, `Time off awaiting approval`.
- **A request stays Requested until its last step is passed.** Each action is one **Change** and one `Time off changed`, whatever it does to the steps: a **Recount** that leaves no step to pass is one entry, not two. A **Worker**'s move to another **Account** is a Change by the System on each open request, even where its days stay the same and nobody had approved it. **History** names a step by the roles it named at that moment, never by its number, which shifts when a step falls away.
- **While a request is Requested, its Events carry an optional part about its approval**: the kinds of approver its current step names, who passed the earlier ones, and, only if this change brought it to the step, why: newly asked, an earlier step passed, started again, or its length changed. The Inbox tells a step's Approvers only when that reason is there, tells the Worker of a correction only when the dates or days changed, and handles an Event without the part as it did before.
- **A request without a copy of its steps reads as the default**, for good, so those open when workflows arrive need no migration, and an **Account**'s own workflow never reaches back to them. **Approved** **Leave** from before reads the same way when it gains days, and its **History** stands as it is.

## Considered Options

- **FGA holding the step**, with tuples for each request's Worker and current step: one exact answer to every question, lists included. But Time would need a write client, an outbox and a reconcile ([0034](./0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)), and since tuples are written after the commit, Time would have to check the step itself anyway.
- **The step as a condition or contextual tuples**, sent with each question: no tuples to store, but no way to list what waits for a User. One condition value answers for a whole ListObjects call, and 100 contextual tuples cover about 50 requests.
- **Skipping a step nobody can decide**, or passing it to another role: no request would wait for us. But a one-step workflow would approve Leave nobody looked at, removing the only holder of a role would remove a second check, and someone the workflow left out would decide.
- **Leave an Approver records being Approved at once**, as in every other product whose documentation says: simpler, and History would show who did it. But the first step's approver could go round the second by recording the Leave, or by waiting until it was over.
- **Sending Approved Leave back to Requested when it gains days**: no refusal to explain, but a Decline over one extra day would end Leave the Worker already had approved, and may have booked around.
- **Open requests following the workflow as it now stands**: a fix to a badly set-up workflow would free the requests stuck in it. But approvals already given would have to be matched to steps since moved, edited or removed, and removing a step would let an open request past the check it was waiting for.
- **Telling everyone a step names at once**: one rule for the first message and the reminders. But the default step names the HR team, who would hear of every request in every Account they cover, where today they hear only of those nobody else can decide.
- **An Event of its own for a passed step**: an Inbox that didn't know it would tell nobody, where one that doesn't know the new part of `Time off changed` tells the Worker their Leave was corrected. But a last approval, or a cut that drops a step, would still be `Time off changed`, so the Inbox would handle both.
- **Writing the default into every open request by a migration**: every request would hold its steps. But the old server can still add one without them after the migration has run ([0012](./0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)), so Time would have to read a missing copy anyway.
- **A switch for each Account**: it could be turned on one Account at a time. But the default already is that switch, as an Account has more steps only once it sets up its own workflow.

## Consequences

- A new kind of approver needs a relation in the model and a release of Time.
- `can_decide_time` is a slightly misleading name. Renaming it would take an expand and contract across the External App contract ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)), to which the five new relations are only additions.
- The Event carries the names and emails of those who passed earlier steps, as it already does its Author's.
- The Inbox must be deployed before Time ([0043](./0043-an-external-app-hears-the-platforms-bus-by-a-rule-in-its-own-sst-app.md)). One without the update tells the Worker of a passed step as a correction, and tells no Approver of the next.
- Time asks the FGA model that was current when it was last deployed, so nobody is made an **HR manager** until Time is deployed after the platform. The Inbox would tell them of requests an older Time won't let them open.
- Time can't be rolled back once an **Account** has a workflow of several steps: an older Time ignores the steps, and one approval would approve the request outright.
- Before the default itself changes, a migration must write the old one into every request without a copy.
- An Administrator recording Leave now gives a reason, even under the default workflow, unless they also hold a role the step names.
- A request stuck in a badly set-up workflow stays stuck when the workflow is fixed, until an Administrator overrides the step, or the Worker withdraws it and asks again.
- A Worker can cut a request to drop a step with a length condition, as they could by asking for less at first.
- Leave already taken can be Declined after the fact, as a backdated request can today.
- An Administrator who misses the Inbox's message finds a request only they can decide in Team's list, but not in its count.
- Time asks ListUsers for the first time, but only of an **Account**, to warn on its workflow's page of a step nobody holds a role for, or of too few people for its steps.
- If everyone who may pass a step has switched off news of requests, nobody hears of one. Novu holds the switches ([0032](./0032-notification-preferences-live-in-novu-one-workflow-per-app.md)), so neither Time nor the Inbox can tell, and the request still shows in Team's count.
