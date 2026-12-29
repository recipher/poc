import { InformationCircleIcon, PlusIcon } from "@heroicons/react/16/solid";
import { legalEntityPage, newLegalEntityPage } from "@poc/chrome/record-pages";
import { canViewLegalEntities, platform } from "@poc/fga";
import { askFga, recordActions } from "@poc/fga/react-router.server";
import { ShellLink } from "@poc/frame/react-router";
import { useNudges } from "@poc/nudge/react-router";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { isCountry } from "@poc/ui/lib/countries";
import { Link, useLocation } from "react-router";

import {
  type AccountLegalEntity,
  accountDataContext,
} from "../data/accounts.server";
import { listSearchOf, tabPageOf, tabSearchFor } from "../lib/search";

import type { Route } from "./+types/account-legal-entities";

/**
 * A page of the Account's Legal Entities, whether the User may open them in
 * Entities (`can_view_legal_entities` on the Account, ADR 0062), and whether
 * they may add one: an Administrator may, unless the Account is Archived.
 * Not found if the User may not view the Account.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const [may, administrator] = await Promise.all([
    recordActions(context, `account:${params.id}`, [canViewLegalEntities]),
    askFga(context, (asker) => asker.check(platform, "administrator")),
  ]);
  const accounts = context.get(accountDataContext);
  const page = tabPageOf(new URL(request.url).search, "legal-entities-page");
  const [account, legalEntities] = await Promise.all([
    accounts.findAccount(params.id),
    accounts.listAccountLegalEntities(params.id, { page }),
  ]);
  return {
    ...legalEntities,
    accountId: params.id,
    canOpen: may[canViewLegalEntities],
    canAdd: administrator && account?.archived === false,
  };
}

/**
 * The Account's Legal Entities tab: a page of the Legal Entities that
 * belong to it, from Account's Copy of Entities' Legal Entities, each with
 * its Country's flag, its legal name and its registration number. Those in
 * use come first by legal name, then the Archived, badged. Its page is
 * `legal-entities-page`, which only its own Pager sets. Shaped like the
 * Workers tab.
 *
 * For a User who may open them there, each row, Archived ones included,
 * opens the Legal Entity in Entities through the Shell, with Entities' list
 * filtered to this Account. Anyone else, such as a Workforce manager, sees
 * plain rows. For an Administrator alone, "Add legal entity", below the
 * list, opens Entities' Add with this Account chosen, except on an Archived
 * Account.
 *
 * It refetches on every `legal-entity` Nudge, whichever Legal Entity, as the
 * Workers tab does on every `worker` one.
 */
export default function AccountLegalEntities({
  loaderData,
}: Route.ComponentProps) {
  const { legalEntities, page, pages, accountId, canOpen, canAdd } = loaderData;
  const { pathname, search } = useLocation();
  useNudges({ kinds: ["legal-entity"] });

  const add = canAdd && <AddLegalEntity accountId={accountId} />;

  if (legalEntities.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <Alert role="note" className="border-0 bg-transparent px-0">
          <InformationCircleIcon aria-hidden className="size-4" />
          <AlertTitle>No legal entities for this account.</AlertTitle>
        </Alert>
        {add}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ul aria-label="Legal entities" className="flex flex-col gap-1">
        {legalEntities.map((legalEntity) => (
          <li key={legalEntity.id}>
            {canOpen ? (
              <ShellLink
                {...legalEntityPage(legalEntity.id, { belongsTo: accountId })}
                className={`${rowClass} hover:bg-muted`}
              >
                <LegalEntityRow legalEntity={legalEntity} />
              </ShellLink>
            ) : (
              <div className={rowClass}>
                <LegalEntityRow legalEntity={legalEntity} />
              </div>
            )}
          </li>
        ))}
      </ul>
      {/* Previous and Next keep the list's search, so it doesn't reset. */}
      <Pager
        label="Legal entities pages"
        page={page}
        pages={pages}
        href={(to) =>
          pathname +
          tabSearchFor(listSearchOf(search), "legal-entities-page", to)
        }
        renderLink={({ href, ...props }) => (
          <Link to={href} preventScrollReset {...props} />
        )}
      />
      {add}
    </div>
  );
}

const rowClass = "flex items-center justify-between gap-3 rounded-md px-3 py-2";

/** A row's flag, legal name and registration number, and its badge. */
function LegalEntityRow({ legalEntity }: { legalEntity: AccountLegalEntity }) {
  const { legalName, country, registrationNumber, archived } = legalEntity;
  return (
    <>
      <span className="flex min-w-0 flex-1 items-center gap-3">
        {isCountry(country) && (
          <Flag country={country} className="h-4 w-auto shrink-0" />
        )}
        <span className="flex flex-col">
          <span className="font-medium">{legalName}</span>
          {registrationNumber && (
            <span className="text-sm text-muted-foreground">
              {registrationNumber}
            </span>
          )}
        </span>
      </span>
      {archived && <ArchivedBadge />}
    </>
  );
}

/**
 * Add legal entity, to Entities' Add through the Shell, with the Account
 * `accountId` chosen (`?belongs-to=`, which Entities checks against the open
 * Accounts).
 */
function AddLegalEntity({ accountId }: { accountId: string }) {
  return (
    <div>
      <Button size="sm" asChild>
        <ShellLink {...newLegalEntityPage({ belongsTo: accountId })}>
          <PlusIcon aria-hidden className="size-4" />
          Add legal entity
        </ShellLink>
      </Button>
    </div>
  );
}
