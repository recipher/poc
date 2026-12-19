import {
  ChangesTab,
  isOneOf,
  rawValue,
  yesNo,
  type ChangeField,
} from "@poc/ui/components/changes-tab";
import { Link, useLocation } from "react-router";

import { requireAdministrator } from "../lib/fga.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import { tabPageOf } from "../lib/list-search";
import {
  milestoneSetListSearchOf,
  milestoneSetTabSearchFor,
} from "../lib/milestone-set-search";
import {
  isMilestoneRole,
  milestoneRoleNames,
  milestoneSetKindNames,
  milestoneSetKinds,
  milestoneSetPoolNames,
  milestoneSides,
  milestonesWithGaps,
  partiesInWords,
  partyKinds,
  offCycle,
  type Milestone,
} from "../lib/milestone-sets";
import { payFrequencies, payFrequencyNames } from "../lib/pay-groups";

import type { Route } from "./+types/milestone-set-changes";

/** Whether `value` is a Milestone as a Change holds one. */
function isMilestone(value: unknown): value is Milestone {
  if (typeof value !== "object" || value === null) return false;
  const milestone = value as Record<string, unknown>;
  return (
    typeof milestone.name === "string" &&
    isOneOf(milestoneSides, milestone.side) &&
    typeof milestone.days === "number" &&
    (milestone.role === null || isMilestoneRole(milestone.role)) &&
    // A Change made before a kind of Party was added has none of it.
    partyKinds.every((party) =>
      ["boolean", "undefined"].includes(typeof milestone[party]),
    )
  );
}

/**
 * A Change's Milestones, in order, one line each: its name, its role if it
 * plays one, its Parties and its gap in words, as the set's page shows
 * them. An Edited Change holds only those it changed, each naming the
 * neighbour its gap counts toward (`RecordedMilestone`), and "None" for a
 * side with none, such as before an added one. Anything else, from
 * another deploy say, raw.
 */
function milestonesValue(value: unknown) {
  if (!Array.isArray(value) || !value.every(isMilestone)) {
    return rawValue(value);
  }
  if (value.length === 0) return "None";
  return (
    <ol aria-label="Milestones" className="flex flex-col gap-1">
      {milestonesWithGaps(value).map((milestone) => (
        <li key={milestone.name}>
          {[
            milestone.name,
            milestone.role && milestoneRoleNames[milestone.role],
            partiesInWords(milestone),
            milestone.gap,
          ]
            .filter(Boolean)
            .join(" · ")}
        </li>
      ))}
    </ol>
  );
}

/** A Milestone set's fields, labelled and in order, as its page shows them. */
const fields = {
  name: { label: "Name" },
  frequency: {
    label: "Pay frequency",
    // None, for an Off-cycle milestone set, says Off-cycle.
    format: (value) =>
      value === null
        ? milestoneSetPoolNames[offCycle]
        : isOneOf(payFrequencies, value)
          ? payFrequencyNames[value]
          : rawValue(value),
  },
  kind: {
    label: "Kind",
    format: (value) =>
      isOneOf(milestoneSetKinds, value)
        ? milestoneSetKindNames[value]
        : rawValue(value),
  },
  default: { label: "Default", format: yesNo },
  archived: { label: "Archived", format: yesNo },
  milestones: { label: "Milestones", format: milestonesValue },
  milestoneSetVersion: {
    label: "Version",
    format: (value) =>
      typeof value === "number" ? `Version ${value}` : rawValue(value),
  },
} satisfies Record<string, ChangeField>;

/**
 * A page of the Milestone set's History, `changes-page`. Its page 404s for
 * an unknown id first.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  return context.get(entitiesDataContext).listMilestoneSetChanges(params.id, {
    page: tabPageOf(url.search, "changes-page"),
  });
}

/**
 * The Milestone set's Changes tab: a page of its History, newest first,
 * Archive and Restore with their Archived field, as a Legal Entity's.
 */
export default function MilestoneSetChanges({
  loaderData,
}: Route.ComponentProps) {
  const { changes, page, pages } = loaderData;
  const { pathname, search } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={fields}
      showArchiveFields
      // Previous and Next keep the list's search, so it doesn't reset.
      href={(to) =>
        pathname +
        milestoneSetTabSearchFor(
          milestoneSetListSearchOf(search),
          "changes-page",
          to,
        )
      }
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
