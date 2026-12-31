# Maintenance is a runtime switch in SSM, checked before sign-in, with subscribers paused behind SQS

Some work can't stay backwards-compatible with the code one deploy behind ([0012](./0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)), and some incidents need writes stopped at once. Either needs **Maintenance**: one **App**, or the **Shell** and every **App**, shut to every **User** while its background work waits. Turning it on mustn't need a deploy, because during an incident the deploy may be what's broken. The **Shell** and each **App** has its own CloudFront distribution, with no shared Router in front, so there's no single door to shut: **every package checks a runtime switch for itself.**

**The switch is one SSM parameter per stage, `/poc/<stage>/platform/maintenance`**, holding JSON: an entry for the whole suite and one per **App** slug, each with when it started and, optionally, when it's expected to end and a message for the page. If both the suite's entry and an **App**'s are on, the suite's wins. The platform creates the parameter with `ignoreChanges` on its value, so a deploy never turns **Maintenance** on or off. A deploy during **Maintenance** (switch on, deploy, switch off) is the usual way through a migration that can't expand and contract. Only `npm run maintenance` (`on`, `off`, `status`) writes it. There's no page for it in Access, because Access, Auth0 or FGA may be what's broken. An **External App** reads the parameter under the same `/poc/<stage>/platform/` path it already knows ([0025](./0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)).

**Each package's server reads the switch through `@poc/auth` and caches it for 30 s, failing open.** If SSM can't be read, the server keeps its last value, or serves normally if it has none: a broken switch never takes the suite down. In **Isolation**, e2e and tests, the switch comes from a `POC_MAINTENANCE` environment variable holding the same JSON, as `POC_IMPERSONATE` does.

**The check is `@poc/auth`'s maintenance middleware (a proxy step in a Next App), first in each package's chain, before Isolation, sign-in and framing, and no one gets past it, Administrators included.** An **App** under **Maintenance** answers every request with 503 and `Retry-After`, and shows `@poc/chrome`'s maintenance page, whether the **Shell** frames it, it's opened at its **Own URL**, or it runs in **Isolation**. The **Shell** marks it in the navigation. When the whole suite is under **Maintenance**, the **Shell** shows the page itself and frames nothing. The step needs nothing but the switch: no Auth0, FGA, **Session** or database. Anyone with a page already open finds out on their next request.

**Every writer that belongs to an **App** under Maintenance waits, and nothing is lost:**

- **Every Bus subscriber with a failure queue reads from an SQS queue** that its rule targets, not from the rule directly. `npm run maintenance` pauses an **App**'s subscriber by disabling its event source mapping, and resumes it by enabling it again. Events wait in the queue, which keeps them for 14 days, SQS's longest. So **Maintenance** can last no more than 14 days, and `status` warns after 7. The mapping's `enabled` is the script's, not the deploy's (`ignoreChanges`), so a deploy during **Maintenance** doesn't resume it. In case the cache's 30 s or drift lets a batch through, the handler checks the switch too and hands the batch back: it puts a fresh copy of each record on its own queue, 15 minutes off (SQS's longest delay), and acknowledges the original, reporting as failed only a record it couldn't put back. A copy's receive count starts again, so a handed-back batch never counts towards `maxReceiveCount`, which stays low (5), and an Event that fails for good reaches `<Name>FailedEvents` in about 15 minutes. A copy put back whose original then isn't deleted is handled twice, which every handler tolerates, as it does any duplicate.
- **Outbox sweeps and Service's retention job skip their runs.** The outbox keeps its rows until the **App** reopens.
- **Losses that were already acceptable stay acceptable.** Service's subscriber stays unbuffered ([0037](./0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)) and drops **Page views** while Service is under **Maintenance**. The NudgeForwarder drops **Nudges** while the whole suite is under **Maintenance**.
- **A Holidays Sync or an Entities Bulk generation already running finishes.** The maintenance page stops new ones from starting.

Which subscribers and jobs belong to which **App** is one map in `infra/`, which a test holds to every subscriber and job declared there.

`npm run maintenance` runs in this order:

- **On:** it writes the switch, then pauses the writers. **Users** stop writing first, and batches already running finish.
- **Off:** it resumes the writers, then clears the switch. The **App**'s **Copies** catch up just before **Users** return.

Running it again is always safe, so a run that stopped halfway is fixed by repeating it. `status` reports the switch and every mapping, and flags any that disagree.

## Considered Options

- **A deploy-time environment variable**: nothing new to build, but turning **Maintenance** on would need a deploy.
- **A DynamoDB item or AWS AppConfig**: either works, but **External Apps** already read the platform's SSM path, and the switch is read rarely enough that SSM's limits don't matter.
- **A CloudFront Router, function or WAF rule in front of everything**: there is no shared distribution to put it on. Adding one would change how every **App** is addressed.
- **Letting Administrators past to check the work before reopening**: the check would depend on Auth0 and FGA, which may be what's under **Maintenance**, and every framed **App** signs in separately ([0004](./0004-each-package-signs-in-as-its-own-auth0-client.md)). Work is rehearsed on `qa` instead. A bypass token in the parameter could be added later without changing the rest.
- **Read-only Maintenance, where Users still read but every write is refused**: more useful, but every write path would have to honour it. Left until there's a case for it.
- **Subscribers throwing during Maintenance, and redriving `<Name>FailedEvents` on reopening**: no new resources, but redriving is by hand and delivery order is lost.
- **An EventBridge archive, replayed on reopening**: replay is by time window, so it can't easily separate one **App**'s Events.

## Consequences

- New resources: the parameter, `ssm:GetParameter` on it for every package's server (Holidays' too, once it re-vendors `@poc/auth`), and an SQS queue in front of each buffered subscriber. The subscribers' handlers take SQS records that carry the EventBridge Event.
- Moving each subscriber onto its queue is one deploy, rehearsed on `qa`. EventBridge's own retries cover the swap.
- An **External App** honours **Maintenance** only once it re-vendors `@poc/auth`. The contract between the **Shell** and its **Apps** grows additively only: the switch's parameter name (`maintenanceParameter`), the mapping tags `npm run maintenance` finds a subscriber by (`mappingTags`), and the read grant `platformMaintenance()` returns join its deploy-time part. Neither the **Contract level** nor the **Contract floor** moves.
- **Users** are warned ahead of **Planned Maintenance** by a banner, announced in the same parameter ([0054](./0054-planned-maintenance-is-announced-in-the-switch-under-its-own-key-and-never-starts-by-itself.md)).
