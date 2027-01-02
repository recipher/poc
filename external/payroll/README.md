# Payroll

Payroll is an **External App**: a React Router App the Shell frames at `/payroll`, built, checked and deployed on its own ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). Its records are what **Workers** are paid in each **Pay run** ([the glossary](../../docs/glossary/payroll.md)), and it takes the place of the application that had its entry in the Shell’s navigation ([ADR 0041](../../docs/adr/0041-unmigrated-applications-are-listed-as-links-that-leave-the-shell.md)).

It has one page, `/`, which says Payroll is being built and links to the old application, leaving the Shell. It has no Sections, hears and announces no Events, offers no Tools and sends no Notifications.

What every External App shares (setup, running it, database, checks and vendored `@poc/*`) is in [docs/external-apps.md](../../docs/external-apps.md): this README holds what is Payroll’s own.

## The old application

Its address on each stage is in `infra/old-payroll.ts`, linked to the site as `OldPayroll` and read by `app/lib/old-payroll.server.ts`. Without one, the page leaves the link out. Delete all three, with the link in `sst.config.ts` and `sst-resource.d.ts`, once Payroll replaces it.

## Setup

Set up as [every External App is](../../docs/external-apps.md#setup), with `payroll` as its slug: its own SST app, `poc-payroll`, its deploy client, `poc-payroll-deploy`, and its FGA client, `payroll`, whose secrets are `FgaPayrollClientId` and `FgaPayrollClientSecret`. Its dev port is 5187.

**The gate** is the root’s last middleware, `appGate`, which checks `can_view` on `app:payroll`: an **Administrator**, an **Account Owner** (through the fixed `account_app` tuple) or a **Payroll manager** (through a tuple the Account App writes) may view it ([ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)). A member of a **Payroll team** may not.

## Per stage

On `qa`, make Payroll’s two clients by hand and set its five secrets ([The deploy client](../../docs/external-apps.md#the-deploy-client), [FGA](../../docs/external-apps.md#fga)). Deploy the platform first, from a commit with Payroll’s Admission, then Payroll. Once the platform is deployed, the Shell no longer links to the old application, so deploy Payroll straight after.

## The database

Laid out as [every External App’s](../../docs/external-apps.md#the-database), with no tables: no migration, and a seed that writes nothing. Payroll has no subscriber, outbox or sweep, so its row in the platform’s `infra/writers.ts` is empty.

## e2e

Runs as [every External App’s](../../docs/external-apps.md#e2e) does, with the stub at `https://localhost:5391` and Payroll at `http://payroll.poc.localhost:5390`, on a database, `payroll_e2e`, and FGA store, `payroll-e2e`, of its own. `alice` is an Administrator, `paula` a Payroll manager, and `will` has no tuples and is refused.
