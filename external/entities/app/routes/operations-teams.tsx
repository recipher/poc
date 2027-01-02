import {
  byCountryName,
  countryName,
  type Country,
} from "@poc/ui/lib/countries";
import { regionName } from "@poc/ui/lib/regions";

import { OperationsTeamIcon } from "../components/record-icons";
import { RecordList } from "../components/record-list";
import { entitiesDataContext } from "../data/legal-entities.server";
import { requireAdministrator } from "../lib/fga.server";
import { operationsTeamNoun } from "../lib/nouns";
import { teamKindNames, teamKinds } from "../lib/operations-teams";
import {
  operationsTeamsAddress,
  operationsTeamListSearchOf,
} from "../lib/operations-team-search";

import type { Route } from "./+types/operations-teams";

export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  const list = operationsTeamListSearchOf(url.search);
  const entities = context.get(entitiesDataContext);
  const [countries, page] = await Promise.all([
    entities.listOperationsTeamCountries(),
    entities.searchOperationsTeams(list.query, list),
  ]);
  return {
    ...list,
    countries: [
      ...new Set<Country>([
        ...countries,
        ...(list.country ? [list.country] : []),
      ]),
    ].sort(byCountryName),
    ...page,
  };
}

export function meta() {
  return [{ title: "Operations Teams" }];
}

export default function OperationsTeams({ loaderData }: Route.ComponentProps) {
  const { countries, operationsTeams, pages, total, ...list } = loaderData;

  return (
    <RecordList
      noun={operationsTeamNoun}
      icon={OperationsTeamIcon}
      address={operationsTeamsAddress}
      placeholder="Name"
      selects={[
        {
          kind: "select",
          name: "country",
          label: "Country",
          all: "All Countries",
          options: countries.map((each) => ({
            value: each,
            label: countryName(each),
          })),
        },
        {
          kind: "select",
          name: "kind",
          label: "Team kind",
          all: "All kinds",
          options: teamKinds.map((each) => ({
            value: each,
            label: teamKindNames[each],
          })),
        },
      ]}
      list={list}
      pages={pages}
      total={total}
      adds
      rows={operationsTeams.map(({ id, name, country, kind, region }) => ({
        id,
        title: name,
        country,
        details: [
          teamKindNames[kind] + (region ? ` · ${regionName(region)}` : ""),
        ],
      }))}
    />
  );
}
