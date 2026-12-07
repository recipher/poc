# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY-MAP.md`** at the repo root, then the context glossaries it points to that touch your topic.
- **`docs/adr/`**: read ADRs that touch the area you're about to work in.

If any of these files don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront. The `/domain-modeling` skill (reached via `/grill-with-docs` and `/improve-codebase-architecture`) creates them lazily when terms or decisions actually get resolved.

## File structure

This repo has several contexts, each with its own glossary under `docs/glossary/`, listed in the root `GLOSSARY-MAP.md`. Each term is defined in exactly one context. The ADRs are system-wide, in one `docs/adr/`.

```
/
├── GLOSSARY-MAP.md
├── docs/
│   ├── glossary/
│   │   ├── platform.md   ← Shell, Apps, addresses, navigation
│   │   ├── identity.md   ← Users, Sessions, Administrators, Impersonation
│   │   └── records.md    ← Workers, Accounts, History, Events, Copies, Nudges
│   └── adr/              ← every decision, system-wide
└── packages/
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in its context's glossary. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0002 (the App owns its location), but worth reopening because…_
