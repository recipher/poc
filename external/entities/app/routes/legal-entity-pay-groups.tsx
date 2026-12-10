import { InformationCircleIcon } from "@heroicons/react/16/solid";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";

import { entitiesDataContext } from "../data/legal-entities.server";
import { payGroupAnchor, payScheduleInWords } from "../lib/pay-groups";

import type { Route } from "./+types/legal-entity-pay-groups";

/**
 * The Legal Entity's Pay groups, Archived ones too. Its page 404s for an
 * unknown id first.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  return {
    payGroups: await context.get(entitiesDataContext).listPayGroups(params.id),
  };
}

/**
 * The Legal Entity's Pay groups tab, its page's first: each Pay group's
 * name, and its Pay frequency and rule in words, open ones first, then
 * Archived ones with their badge. Each row's id is what the header's links
 * to it go to. A Legal Entity with none, which a server a deploy behind can
 * still add, says so.
 */
export default function LegalEntityPayGroups({
  loaderData,
}: Route.ComponentProps) {
  const { payGroups } = loaderData;

  if (payGroups.length === 0) {
    return (
      <Alert role="note" className="border-0 bg-transparent px-0">
        <InformationCircleIcon aria-hidden className="size-4" />
        <AlertTitle>No pay group yet</AlertTitle>
      </Alert>
    );
  }

  return (
    <ul aria-label="Pay groups" className="flex flex-col divide-y">
      {payGroups.map((payGroup) => (
        <li
          key={payGroup.id}
          id={payGroupAnchor(payGroup.id)}
          className="flex items-center justify-between gap-3 py-3"
        >
          <span className="flex min-w-0 flex-col">
            <span data-pay-group-name className="font-medium">
              {payGroup.name}
            </span>
            <span data-pay-schedule className="text-sm text-muted-foreground">
              {payScheduleInWords(payGroup)}
            </span>
          </span>
          {payGroup.archived && <ArchivedBadge />}
        </li>
      ))}
    </ul>
  );
}
