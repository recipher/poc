# Expenses

Expenses is an **External App**: a React Router App the Shell frames at `/expenses`, built, checked and deployed on its own ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). Its records are the **Expenses** **Workers** claim back, and their approval ([the glossary](../../docs/glossary/expenses.md)).

It has one page, `/`, which says there are none. It has no Sections, hears and announces no Events, offers no Tools and sends no Notifications.

What every External App shares (setup, running it, database, checks and vendored `@poc/*`) is in [docs/external-apps.md](../../docs/external-apps.md): this README holds what is Expenses’s own.

## Setup

Set up as [every External App is](../../docs/external-apps.md#setup), with `expenses` as its slug: its own SST app, `poc-expenses`, its deploy client, `poc-expenses-deploy`, and its FGA client, `expenses`, whose secrets are `FgaExpensesClientId` and `FgaExpensesClientSecret`. Its dev port is 5188.

**The gate** is the root’s last middleware, `appGate`, which checks `can_view` on `app:expenses`. Its one tuple is the fixed `platform`, so only an **Administrator** may view it.

## Per stage

On `qa`, make Expenses’s two clients by hand and set its five secrets ([The deploy client](../../docs/external-apps.md#the-deploy-client), [FGA](../../docs/external-apps.md#fga)). Deploy the platform first, from a commit with Expenses’s Admission, then Expenses.

## The database

Laid out as [every External App’s](../../docs/external-apps.md#the-database), with no tables: no migration, and a seed that writes nothing. Expenses has no subscriber, outbox or sweep, so its row in the platform’s `infra/writers.ts` is empty.

## e2e

Runs as [every External App’s](../../docs/external-apps.md#e2e) does, with the stub at `https://localhost:5393` and Expenses at `http://expenses.poc.localhost:5392`, on a database, `expenses_e2e`, and FGA store, `expenses-e2e`, of its own. `alice` is an Administrator, and `will` has no tuples and is refused.
