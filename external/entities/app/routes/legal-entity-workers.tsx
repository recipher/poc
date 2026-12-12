import { ShellLink } from "@poc/frame/react-router";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { searchOf } from "@poc/ui/lib/search-string";
import { data, useLocation, useNavigate } from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";
import {
  requireLegalEntityView,
  viewableAccounts,
  workersViewable,
} from "../lib/legal-entity-access.server";
import { listSearchOf, searchFor } from "../lib/search";

import type { Route } from "./+types/legal-entity-workers";

/** The Pay group filter's param, after the list's search. */
const payGroupParam = "pay-group";

/** The Pay group filter's value for every Pay group. */
const all = "all";

/**
 * The Legal Entity's Workers, not Archived, in its Pay groups, from
 * Entities' Copy of Workers (ADR 0064), only those in the Pay group
 * `pay-group` names, if it's one the filter offers (else All), the Pay
 * groups it offers, and whether it's Internal, whose Workers each show
 * their Account. Each Worker says whether their name links to their page
 * in Worker: only for a User Worker lets open it there. Its page 404s for
 * an unknown id first, then is Not permitted to a User who may not view
 * the Legal Entity (ADR 0062). Anyone but an Administrator sees only the
 * Workers of the Accounts whose Legal Entities they may view, from the
 * cached list filter (ADR 0035), and those Workers' Pay groups: its
 * Employer of record's Accounts' users only those Accounts' (ADR 0064).
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const legalEntity = await entities.findLegalEntity(params.id);
  if (!legalEntity) throw data(null, { status: 404 });
  const view = await requireLegalEntityView(context, {
    id: legalEntity.id,
    accountId: legalEntity.belongsTo?.id ?? null,
  });
  const asked = new URLSearchParams(url.search).get(payGroupParam);
  const { workers, payGroups } = await entities.listLegalEntityWorkers(
    legalEntity.id,
    {
      accounts: view.employerOfRecord
        ? view.accounts
        : await viewableAccounts(context),
    },
  );
  const payGroup = payGroups.some(({ id }) => id === asked)
    ? asked!
    : undefined;
  const shown = workers.filter(
    (worker) => !payGroup || worker.payGroup.id === payGroup,
  );
  const linked = await workersViewable(
    context,
    shown.map((worker) => worker.account?.id ?? null),
  );
  return {
    internal: legalEntity.belongsTo === null,
    payGroup,
    payGroups,
    workers: shown.map((worker) => ({
      ...worker,
      linked: linked(worker.account?.id ?? null),
    })),
  };
}

/**
 * The Pay group filter: All, then each Pay group with Workers, an Archived
 * one marked so. Choosing one keeps the list's search and the page's path.
 */
function PayGroupFilter({
  payGroup,
  payGroups,
}: Pick<Route.ComponentProps["loaderData"], "payGroup" | "payGroups">) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <Select
      value={payGroup ?? all}
      onValueChange={(picked) => {
        const params = new URLSearchParams(
          searchFor(listSearchOf(search)).slice(1),
        );
        if (picked !== all) params.set(payGroupParam, picked);
        void navigate(
          { pathname, search: searchOf(params) },
          { replace: true, preventScrollReset: true },
        );
      }}
    >
      <SelectTrigger aria-label="Pay group" className="w-full sm:w-64">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={all}>All</SelectItem>
        {payGroups.map(({ id, name, archived }) => (
          <SelectItem key={id} value={id}>
            {archived ? `${name} (archived)` : name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * The Legal Entity's Workers tab: the Pay group filter above each Worker's
 * name and Pay group, and, on an Internal Legal Entity, their Account, or
 * Unallocated. Each name links to the Worker's page in Worker, through the
 * Shell, when the Worker says so. A Misassigned Worker is listed like any
 * other: Worker decides that (ADR 0061).
 */
export default function LegalEntityWorkers({
  loaderData,
}: Route.ComponentProps) {
  const { internal, payGroup, payGroups, workers } = loaderData;

  return (
    <div className="flex flex-col gap-4">
      <PayGroupFilter payGroup={payGroup} payGroups={payGroups} />
      {workers.length === 0 ? (
        <p className="text-sm text-muted-foreground">No workers.</p>
      ) : (
        <Table aria-label="Workers" className="rounded-md border">
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Pay group</TableHead>
              {internal && <TableHead>Account</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {workers.map((worker) => (
              <TableRow key={worker.id}>
                <TableCell>
                  {worker.linked ? (
                    <ShellLink
                      app="worker"
                      to={`/workers/${worker.id}`}
                      className="underline"
                    >
                      {worker.name}
                    </ShellLink>
                  ) : (
                    worker.name
                  )}
                </TableCell>
                <TableCell>{worker.payGroup.name}</TableCell>
                {internal && (
                  <TableCell>{worker.account?.name ?? "Unallocated"}</TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
