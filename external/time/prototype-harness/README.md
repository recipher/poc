# PROTOTYPE: browsing Country and Region templates (#1441)

Throwaway, never merged. **Question:** where are templates browsed, and what do the list and a template's page look like? **Answer: variant E.**

From `external/time`: `npm ci --ignore-scripts`, then `npm run templates:prototype`, and open <http://localhost:5997/policies?variant=E>. It needs no sign-in or database: the templates are the real ones, the Policies are made up, and nothing is saved.

- **A**: a Policies / Templates switch over the side list, and a template as a document.
- **B**: a full-width table, a Type a column, and a template's page with a side panel.
- **C**: templates inside the Policies list itself.
- **D**: A's list with B's table of Types on a template's page.
- **E, chosen**: B's list, with a template's page headed as a Policy's is, its sources beside it, and the ways in from Policies.

The bar at the bottom, or ← and →, switches variant, and `?world=all` gives every place a Policy. `node prototype-harness/shots.mjs <folder>` takes a picture of each.
