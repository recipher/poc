# PROTOTYPE: Leave approval in Time (#1553)

Throwaway, never merged. Three variants of setting up an Approval workflow, deciding a step and following a request. Everything is in memory: a reload starts again.

From the repo's root: `npx vite --config external/time/approval-prototype/vite.config.ts`, then http://localhost:5996/?variant=A

- `?variant=` A (today's screens, plus steps), B (in words, one queue), C (grid and tracks)
- `?as=` priya (Account Owner), tom (Workforce manager), hana (HR manager and a Worker), marcus (our HR team), ada (Administrator), elena (Worker)
- `?view=` approvals, team, mine
- `?variant=D` is the one chosen

## Verdict

D: A's cards for setting up, B's queue for deciding, A's vertical list for following. Steps a request doesn't need are left out, a step still to pass names no people, and our HR team reads "The HR team". The answer is on #1553.
