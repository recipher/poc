import { ShellLink } from "@poc/frame/react-router";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { NothingYet, NoMatch } from "@poc/ui/patterns/empty-state";
import { searchOf } from "@poc/ui/lib/search-string";
import { data, useLocation, useNavigate } from "react-router";

import { WorkerIcon } from "../components/record-icons";
import { entitiesDataContext } from "../data/legal-entities.server";
import { notPermitted } from "../lib/fga.server";
import {
  paidWorkersSeen,
  requireLegalEntityView,
  workersViewable,
} from "../lib/legal-entity-access.server";
import { workerNoun } from "../lib/nouns";
import { workerPage } from "../lib/pages";
import { listSearchOf, searchFor } from "../lib/search";

import type { Route } from "./+types/legal-entity-workers";

const payGroupParam = "pay-group";

const all = "all";

export async function loader({ url, params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const legalEntity = await entities.findLegalEntity(params.id);
  if (!legalEntity) throw data(null, { status: 404 });
  const accountId = legalEntity.belongsTo?.id ?? null;
  const view = await requireLegalEntityView(context, {
    id: legalEntity.id,
    accountId,
  });
  const accounts = await paidWorkersSeen(context, view, accountId);
  if (accounts === undefined) notPermitted();
  const asked = new URLSearchParams(url.search).get(payGroupParam);
  const { workers, payGroups } = await entities.listLegalEntityWorkers(
    legalEntity.id,
    { accounts },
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

/** Shows one Pay group's Workers, or everyone's, keeping the list's search. */
function useChoosePayGroup() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (payGroup?: string) => {
    const params = new URLSearchParams(
      searchFor(listSearchOf(search)).slice(1),
    );
    if (payGroup) params.set(payGroupParam, payGroup);
    void navigate(
      { pathname, search: searchOf(params) },
      { replace: true, preventScrollReset: true },
    );
  };
}

function PayGroupFilter({
  payGroup,
  payGroups,
  onChoose,
}: Pick<Route.ComponentProps["loaderData"], "payGroup" | "payGroups"> & {
  onChoose: (payGroup?: string) => void;
}) {
  return (
    <Select
      value={payGroup ?? all}
      onValueChange={(chosen) => onChoose(chosen === all ? undefined : chosen)}
    >
      <SelectTrigger aria-label="Pay group" className="w-full sm:w-64">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={all}>All</SelectItem>
        {payGroups.map(({ id, name, archived }) => (
          <SelectItem key={id} value={id}>
            {archived ? `${name} (Archived)` : name}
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
  const choosePayGroup = useChoosePayGroup();
  const chosen = payGroups.find(({ id }) => id === payGroup);

  return (
    <div className="flex flex-col gap-4">
      <PayGroupFilter
        payGroup={payGroup}
        payGroups={payGroups}
        onChoose={choosePayGroup}
      />
      {workers.length === 0 ? (
        chosen ? (
          <NoMatch
            noun={workerNoun}
            filters={[`Pay group: ${chosen.name}`]}
            onClear={() => choosePayGroup()}
          />
        ) : (
          <NothingYet
            icon={WorkerIcon}
            noun={workerNoun}
            line="They appear here once they’re in one of this Legal Entity’s Pay groups."
          />
        )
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
