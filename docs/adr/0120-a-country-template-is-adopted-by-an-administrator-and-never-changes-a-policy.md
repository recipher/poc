# A Country template is adopted by an Administrator, and never changes a Policy

Status: Proposed

We have researched the statutory minimum leave of 114 **Countries** ([the report](../research/country-leave.md)) so that an **Administrator** needn't start each **Country Policy** from nothing. A Country Policy changes its **Workers'** **Entitlements** the moment it exists, and none of this has been legally reviewed. **So each Country's figures are a Country template, kept in Time's code, one file a Country, with its sources, the date checked and what it can't hold. In production a template is in force for nobody until an Administrator adopts it, which copies it into an ordinary Country Policy that is theirs to change. A newer template never reaches that Policy: its page says there is one and shows what differs.** Off production, the seed adopts a template for every Country with no Policy.

## Considered Options

- **A migration that makes every Country Policy in production**: ready at once, but Workers' Entitlements would change without anyone deciding to, on figures nobody had checked.
- **Following the template**, so that a Policy updates when the law does: the same fault each time a law changes, and it would overwrite what the Administrator had changed.
- **Templates in the database, edited in the App**: they could change without a deploy, but would lose review by pull request, which is where a source is checked.

## Consequences

- A change in the law reaches nobody until an Administrator acts on it. A template's page can only say so.
- A Policy keeps which template and version it was adopted from, to know what is newer. Every earlier version stays in the code, so the page can say what changed since, and a test holds each version to a record of it, so none changes without a new one. Only the date a source was checked may: checking it again and finding the same law is no news to an Administrator.
- An **Administrator** marks a newer version as dealt with, whether or not they changed the Policy for it, and nobody is told of that version again.
- The report's counts and tables are generated from the templates, and a test fails while they're out of date, so the two can't disagree. Every **Country** researched has a template or a reason it isn't offered. What a template doesn't hold, such as other statutory leave, stays in the research.
- A **Region** has a template too, adopted the same way into a **Region Policy**. It sets only what the Region's law adds to its Country's.
- Several templates are right only with something done for each Worker, such as an earlier **Service date** in Poland. Adopting one lists these; nothing checks that they're done.
