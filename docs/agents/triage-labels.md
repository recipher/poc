# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repo's issue tracker.

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

Edit the "Label in our tracker" column to match whatever vocabulary you actually use.

## `design-system`

Marks a proposal to add a Pattern or Foundation to the design system, beside its state label. `docs/design-system.md` (Proposing an addition) says when to raise one and what it contains. On these issues the states mean:

| Label             | Meaning                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------- |
| `needs-triage`    | Proposed, and waiting for an answer. The work that needed it has gone ahead                 |
| `needs-info`      | The proposal needs more before it can be answered                                           |
| `ready-for-agent` | Yes. One issue covers the whole job, and closes when no copy marked with its number is left |
| `wontfix`         | No. The issue closes with the reason                                                        |

- **On a yes**, the first pull request adds the shared part to `@poc/ui`, with its example, doc comment and, for a Pattern, its line in the guide, and swaps the platform Apps’ copies. Then each External App re-vendors and swaps its own in a pull request of its own.
- **On a no**, copies of a Pattern stay in their Apps, and each marker becomes a short comment on why they’re separate. A Foundation is swapped for the existing one the answer names, and any lint exception for it goes.
- **The closed issue is the only record of a refusal**: write nothing to `.out-of-scope/`, and look for earlier refusals among the closed `design-system` issues. Raise one again only when something has changed, such as a third App needing it.
