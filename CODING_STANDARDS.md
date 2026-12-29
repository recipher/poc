# Coding standards

Judgement calls for review. ESLint, TypeScript and Prettier enforce the mechanical rules: they're not repeated here.

## Reuse

- **Find the sibling first.** A new lookup or guard has a neighbour: `findApp` beside a new `find…`, one loader's `require…` beside another's. Reuse it, or extend it for the new case. The second copy of a guard or lookup moves into `app/lib/*.server.ts` or the owning package.
- **The owner exports the name.** Role names, table names, Event `detail-type`s and link names come from the package that owns them, imported by `infra/` and every other user, never written out again as a string.

## Names

- **An identifier keeps its column's name.** A field holding a `sub` is `userSub`, not `user`; a Kysely select keeps the column's name rather than aliasing an identifier to an entity.
- **Glossary terms, as the glossary writes them.** Code, copy and docs use the terms in the glossaries `GLOSSARY-MAP.md` lists, capitalised as there, never an `_Avoid_` word. A spec's wording doesn't override the glossary.
- **Copy uses typographic quotes**: `’` and `“ ”`, not `'` and `"`. Lint checks JSX text and READMEs; review the copy it can’t see: string literals, seed data and `docs/`.

## Behaviour

- **A shared option fires everywhere it's passed.** An option added to `@poc/auth`, `@poc/frame` or another shared package runs in every App that passes it, on every path that reaches it (framed, top-level and Isolated). Check each path against the spec.
- **A cookie-authenticated request that isn't a GET, HEAD or OPTIONS has its `Origin` checked** against the package's own public origin (`APP_URL` for an App, `SHELL_URL` for the Shell), so a cross-site form can't act for a signed-in User. `@poc/auth` checks it for every request with a Session, and for `/auth/*`'s POSTs; an endpoint outside that step makes the check itself, with `fromOrigin`.
- **A client gets only what its credentials may do.** Where a service splits read and write credentials, the code path that writes holds a writer and the one that reads a reader, even where local development doesn't enforce the split.
- **Tests ask what browsers answer.** jsdom gives roles that browsers don't (a `<header>` inside `<main>` is a `banner` in jsdom only): query by a role the e2e suite could also find, or by a named region.
- **A test awaits an effect's side effect.** What a `useEffect` causes (a `window.open`, a `postMessage`, a fetch, a callback) is asserted inside `waitFor`, not straight after a `findBy…` for something else: the effect can run a tick after the render the `findBy…` saw.
- **A test leaves its stubbed globals to Vitest.** Each platform Vitest project sets `unstubGlobals: true`, which restores them before the file's next test, after Testing Library has unmounted the last one. A test's own `afterEach(vi.unstubAllGlobals)` runs before that unmount, so an effect still to run calls the real `fetch` and logs its failure. Stub in `beforeEach`, not `beforeAll`: the restore undoes a stub made once for the file.

## Infrastructure

- **A new AWS resource or IAM principal has the user's go-ahead**, recorded in the spec or the PR, before it's built: it costs money and access on real stages.

## Docs

- **One home per fact.** A rule, list or wiring lives in one doc, and the others link to it. A README says what the code can’t (behaviour, reasons, gotchas) and points at the code for what it can (routes, columns, exports, which link each server gets). The test: a sentence that renaming a prop, field or export would make wrong belongs in the code. `npm run lint:docs` caps hand-written READMEs at 250 lines and checks links and `#anchor` headings.
- **A comment says what the name and type can’t**: units, reasons, gotchas, what it relates to. `/** The keys file’s contents. */` on `FgaKeys` says nothing; `/** in US dollars */` on a cost does. Reject narration JSDocs that:
  - walk through a React component’s JSX, props or copy;
  - recite each variant of a Result/Failure union declared directly below;
  - restate a trivial test helper’s name or the `describe`/`it` title right below;
  - repeat the same boilerplate header across a family of data or template files.
- **Cite the ADR, not the ticket.** A ticket or spec number goes in a doc only when the ticket holds discussion recorded nowhere else. Lint checks comments and READMEs; review `docs/`.
- **Docs describe what’s there.** No “yet”, “will”, “so far” or “for now” about another ticket’s work: the next ticket makes it stale. Lint catches the clearest cases in comments and READMEs; review `docs/`, and a comment’s “No X yet”.
