# Framing is allow-listed, and fails closed without a domain

An **App** can be framed only by the **Shell** and by its own **Bridge**, and the Shell only by the Apps, enforced with CSP `frame-ancestors`. Apps learn the Shell's origin from `SHELL_URL`. SST links are one-way: the Shell links the Apps to get their URLs, so the Apps can't also link the Shell without a cycle. Instead, `infra/domain.ts` works out the Shell's URL up front from the stage's domain and passes it to the Apps.

Stages without a domain only learn their CloudFront URLs at deploy time, too late to pass to the Apps, so they don't set `SHELL_URL`. There, Apps refuse all framing, and the Shell can't show them. We chose to fail closed: an App that allowed any framer to frame it could be clickjacked.

## Considered Options

- **Allow any framer when `SHELL_URL` is unset**: would make domainless stages work, at the cost of leaving them open to clickjacking.
- **Look up the Shell's URL at runtime** (from SSM or similar): would remove the cycle, but adds infrastructure and a request to every App's cold start for something the stage's domain already tells us.

## Consequences

- An **External App** deploys from its own SST app, so nothing passes it `SHELL_URL`: it computes the Shell's URL from the stage's domain by the same convention ([0025](./0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)).
