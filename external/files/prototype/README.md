# PROTOTYPE: the main screens of Files (#1303)

Throwaway, never merged. Four variants of Files, for staff and for outsiders, on one page. Everything is in memory: a reload starts again.

From the repo's root: `npx vite --config external/files/prototype/vite.config.ts`, then http://localhost:5998/?variant=A

- `?variant=` A (Suite pattern), B (Worklist), C (By Counterparty), D (B, with C's page for each Counterparty)
- `?as=` ops, admin, provider, account, worker

## Verdict

D, for staff and outsiders: B's to-do list and its one page for outsiders, with C's page for each Counterparty, and each record on a page of its own. The answer is on #1303.
