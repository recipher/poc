import { Badge } from "@poc/ui/components/badge";

import { MilestoneSetIcon } from "../components/record-icons";
import { RecordList } from "../components/record-list";
import { entitiesDataContext } from "../data/legal-entities.server";
import { requireAdministrator } from "../lib/fga.server";
import {
  milestoneSetListSearchOf,
  milestoneSetsAddress,
} from "../lib/milestone-set-search";
import {
  milestoneSetKindNames,
  milestoneSetKinds,
  milestoneSetPoolNames,
  milestoneSetPools,
  poolOf,
} from "../lib/milestone-sets";
import { milestoneSetNoun } from "../lib/nouns";

import type { Route } from "./+types/milestone-sets";

export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  const list = milestoneSetListSearchOf(url.search);
  const page = await context
    .get(entitiesDataContext)
    .searchMilestoneSets(list.query, list);
  return { ...list, ...page };
}

export function meta() {
  return [{ title: "Milestone Sets" }];
}

export default function MilestoneSets({ loaderData }: Route.ComponentProps) {
  const { milestoneSets, pages, total, ...list } = loaderData;

  return (
    <RecordList
      noun={milestoneSetNoun}
      icon={MilestoneSetIcon}
      address={milestoneSetsAddress}
      placeholder="Name"
      selects={[
        {
          kind: "select",
          name: "frequency",
          label: "Pay frequency",
          all: "All frequencies",
          options: milestoneSetPools.map((each) => ({
            value: each,
            label: milestoneSetPoolNames[each],
          })),
        },
        {
          kind: "select",
          name: "kind",
          label: "Kind",
          all: "All kinds",
          options: milestoneSetKinds.map((each) => ({
            value: each,
            label: milestoneSetKindNames[each],
          })),
        },
      ]}
      list={list}
      pages={pages}
      total={total}
      adds
      rows={milestoneSets.map((set) => ({
        id: set.id,
        title: set.name,
        details: [
          `${milestoneSetPoolNames[poolOf(set.frequency)]} · ${milestoneSetKindNames[set.kind]} · Version ${set.latestVersion}`,
        ],
        badges: set.isDefault && <Badge variant="secondary">Default</Badge>,
      }))}
    />
  );
}
