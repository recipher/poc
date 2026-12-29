import { InformationCircleIcon } from "@heroicons/react/16/solid";
import { ShellLink } from "@poc/frame/react-router";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { searchOf } from "@poc/ui/lib/search-string";
import { data, useLocation, useNavigate } from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";
import { seenAs } from "../data/legal-entity-access.server";
import { notPermitted } from "../lib/fga.server";
import {
  requireLegalEntityView,
  viewableAccounts,
  workersViewable,
} from "../lib/legal-entity-access.server";
import { workerPage } from "../lib/pages";
import { listSearchOf, searchFor } from "../lib/search";

import type { Route } from "./+types/legal-entity-workers";

const payGroupParam = "pay-group";

const all = "all";

export async function loader({ url, params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const legalEntity = await entities.findLegalEntity(params.id);
  if (!legalEntity) throw data(null, { status: 404 });
  const view = await requireLegalEntityView(context, {
    id: legalEntity.id,
    accountId: legalEntity.belongsTo?.id ?? null,
  });
  if (!view.whole && !seenAs(view).employerOfRecord) notPermitted();
  const asked = new URLSearchParams(url.search).get(payGroupParam);
  const { workers, payGroups } = await entities.listLegalEntityWorkers(
    legalEntity.id,
    {
      accounts: view.whole ? await viewableAccounts(context) : view.accounts,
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

export default function LegalEntityWorkers({
  loaderData,
}: Route.ComponentProps) {
  const { internal, payGroup, payGroups, workers } = loaderData;

  return (
    <div className="flex flex-col gap-4">
      <PayGroupFilter payGroup={payGroup} payGroups={payGroups} />
      {workers.length === 0 ? (
        <Alert role="note" className="border-0 bg-transparent px-0">
          <InformationCircleIcon aria-hidden className="size-4" />
          <AlertTitle>No workers.</AlertTitle>
        </Alert>
      ) : (
        <ul aria-label="Workers" className="flex flex-col gap-1">
          {workers.map((worker) => {
            const row = (
              <>
                <span className="font-medium">{worker.name}</span>
                <span className="text-sm text-muted-foreground">
                  {internal
                    ? `${worker.payGroup.name} · ${worker.account?.name ?? "Unallocated"}`
                    : worker.payGroup.name}
                </span>
              </>
            );
            return (
              <li key={worker.id}>
                {worker.linked ? (
                  <ShellLink
                    {...workerPage(worker.id)}
                    className="flex flex-col px-3 py-2"
                  >
                    {row}
                  </ShellLink>
                ) : (
                  <div className="flex flex-col px-3 py-2">{row}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
