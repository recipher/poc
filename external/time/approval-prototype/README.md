# PROTOTYPE: Leave approval in Time (#1553)

Throwaway, never merged. Three variants of setting up an Approval workflow, deciding a step and following a request. Everything is in memory: a reload starts again.

From the repo's root: `npx vite --config external/time/approval-prototype/vite.config.ts`, then http://localhost:5996/?variant=A

- `?variant=` A (today's screens, plus steps), B (in words, one queue), C (grid and tracks)
- `?as=` priya (Account Owner), tom (Workforce manager), hana (HR manager and a Worker), marcus (our HR team), ada (Administrator), elena (Worker)
- `?view=` approvals, team, mine
