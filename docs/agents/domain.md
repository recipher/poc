# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root.
- **`docs/adr/`**: read ADRs that touch the area you're about to work in.

If any of these files don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront. The `/domain-modeling` skill (reached via `/grill-with-docs` and `/improve-codebase-architecture`) creates them lazily when terms or decisions actually get resolved.

## File structure

This repo is single-context: one glossary and one set of ADRs cover every package.

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-compose-apps-with-cross-origin-iframes.md
│   ├── 0002-the-app-owns-its-location.md
│   ├── 0003-framing-is-allow-listed-and-fails-closed.md
│   ├── 0004-each-package-signs-in-as-its-own-auth0-client.md
│   ├── 0005-sign-out-is-recorded-server-side-by-sid.md
│   ├── 0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md
│   ├── 0007-the-shell-tells-each-app-frame-its-theme.md
│   ├── 0008-access-is-a-nextjs-app-with-a-server-and-pages-rendered-in-the-browser.md
│   └── 0009-the-shell-app-contract-has-a-framework-neutral-core.md
└── packages/
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0002 (the App owns its location), but worth reopening because…_
