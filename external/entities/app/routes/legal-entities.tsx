import { redirect } from "react-router";

import { LegalEntityIcon } from "../components/record-icons";
import { RecordList } from "../components/record-list";
import { offersBelongsTo } from "../data/legal-entity-access.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import { isAdministrator } from "../lib/fga.server";
import { listFilter } from "../lib/legal-entity-access.server";
import { legalEntityNoun } from "../lib/nouns";
import { legalEntitiesAddress, listSearchOf, searchFor } from "../lib/search";

import type { Route } from "./+types/legal-entities";

export async function loader({ url, context }: Route.LoaderArgs) {
  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  const list = listSearchOf(url.search);
  const entities = context.get(entitiesDataContext);
  const filter = await listFilter(context);
  const offered = await entities.listBelongsTo(filter);
  const { belongsTo } = list;
  if (belongsTo !== undefined && !offersBelongsTo(belongsTo, offered)) {
    throw redirect(url.pathname + searchFor({ ...list, belongsTo: undefined }));
  }
  const [found, administrator] = await Promise.all([
    entities.searchLegalEntities(list.query, { ...list, ...filter }),
    isAdministrator(context),
  ]);
  return {
    ...list,
    ...offered,
    administrator,
    page: found.page,
    pages: found.pages,
    total: found.total,
    legalEntities: found.legalEntities.map(
      ({ id, legalName, country, belongsTo, operationsTeam, ...row }) => ({
        id,
        legalName,
        country,
        belongsTo:
          belongsTo?.name ??
          (row.employerOfRecord ? "Employer of record" : "Internal"),
        operationsTeam: operationsTeam?.name,
      }),
    ),
  };
}

export function meta() {
  return [{ title: "Legal Entities" }];
}

export default function LegalEntities({ loaderData }: Route.ComponentProps) {
  const {
    internal,
    accounts,
    administrator,
    legalEntities,
    pages,
    total,
    ...list
  } = loaderData;

  return (
    <RecordList
      noun={legalEntityNoun}
      icon={LegalEntityIcon}
      address={legalEntitiesAddress}
      placeholder="Legal name or registration number"
      selects={
        // With no Account of theirs, there's nothing but Anyone to choose.
        internal || accounts.length > 0
          ? [
              {
                kind: "select",
                name: "belongs-to",
                label: "Belongs to",
                all: "Anyone",
                options: [
                  ...(internal
                    ? [{ value: "internal", label: "Internal" }]
                    : []),
                  ...accounts.map(({ id, name, archived }) => ({
                    value: id,
                    label: archived ? `${name} (Archived)` : name,
                  })),
                ],
              },
            ]
          : []
      }
      list={list}
      pages={pages}
      total={total}
      adds={administrator}
      rows={legalEntities.map(
        ({ id, legalName, country, belongsTo, operationsTeam }) => ({
          id,
          title: legalName,
          country,
          details: [belongsTo, ...(operationsTeam ? [operationsTeam] : [])],
        }),
      )}
    />
  );
}
