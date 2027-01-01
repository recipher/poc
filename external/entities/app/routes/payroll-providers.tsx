import {
  byCountryName,
  countryName,
  type Country,
} from "@poc/ui/lib/countries";

import { PayrollProviderIcon } from "../components/record-icons";
import { RecordList } from "../components/record-list";
import { entitiesDataContext } from "../data/legal-entities.server";
import { requireAdministrator } from "../lib/fga.server";
import { payrollProviderNoun } from "../lib/nouns";
import {
  payrollProviderKindNames,
  payrollProviderKinds,
} from "../lib/payroll-providers";
import {
  payrollProvidersAddress,
  payrollProviderListSearchOf,
} from "../lib/payroll-provider-search";

import type { Route } from "./+types/payroll-providers";

export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  const list = payrollProviderListSearchOf(url.search);
  const entities = context.get(entitiesDataContext);
  const [countries, page] = await Promise.all([
    entities.listPayrollProviderCountries(),
    entities.searchPayrollProviders(list.query, list),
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
  return [{ title: "Payroll Providers" }];
}

export default function PayrollProviders({ loaderData }: Route.ComponentProps) {
  const { countries, payrollProviders, pages, total, ...list } = loaderData;

  return (
    <RecordList
      noun={payrollProviderNoun}
      icon={PayrollProviderIcon}
      address={payrollProvidersAddress}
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
          label: "Kind",
          all: "All kinds",
          options: payrollProviderKinds.map((each) => ({
            value: each,
            label: payrollProviderKindNames[each],
          })),
        },
      ]}
      list={list}
      pages={pages}
      total={total}
      adds
      rows={payrollProviders.map(({ id, name, country, kind }) => ({
        id,
        title: name,
        country,
        details: [payrollProviderKindNames[kind]],
      }))}
    />
  );
}
