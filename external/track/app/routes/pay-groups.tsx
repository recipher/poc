import { UserGroupIcon } from "@heroicons/react/20/solid";
import { useNudges } from "@poc/nudge/react-router";
import { searchOf } from "@poc/ui/lib/search-string";
import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { PayRunStatusBadge } from "@poc/ui/patterns/pay-run-status-badge";
import { NoMatch, NothingYet } from "@poc/ui/patterns/empty-state";
import { cleared, inUse, showArchived } from "@poc/ui/patterns/filters";
import { ListAndDetail } from "@poc/ui/patterns/list-and-detail";
import { useAddressFilters } from "@poc/ui/react-router";
import { Link, Outlet, useLocation, useParams } from "react-router";

import { NoPayGroupsHeld } from "../components/nothing-held";
import {
  accountFilters,
  legalEntityFilter,
} from "../components/pay-run-filters";
import { askedPageOf, pageOfList, searchForPage } from "../lib/list-page";
import { payGroupNoun } from "../lib/nouns";
import {
  payFrequencyName,
  payGroupFilterValues,
  payGroupSearchOf,
} from "../lib/pay-groups";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-groups";

export async function loader({ url, context }: Route.LoaderArgs) {
  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  const search = payGroupSearchOf(url.search);
  const { payGroups: found, ...options } = await readTrack(context, (track) =>
    track.listPayGroups(search),
  );
  const { items: payGroups, ...paged } = pageOfList(
    found,
    askedPageOf(url.search),
  );
  return { list: search, payGroups, ...paged, ...options };
}

export function meta() {
  return [{ title: "Pay groups" }];
}

/** What an address asks the list for, to tell one list from another. */
const listed = (search: string) =>
  JSON.stringify([payGroupSearchOf(search), askedPageOf(search)]);

export default function PayGroups({ loaderData }: Route.ComponentProps) {
  const {
    list,
    held,
    payGroups,
    total,
    page,
    pages,
    size,
    accounts,
    legalEntities,
  } = loaderData;
  // Any Pay run's change may move a Pay group's latest status.
  useNudges({ kinds: ["pay-run"] });
  const { pathname, search: current } = useLocation();
  const { payGroupId } = useParams();
  const address = useAddressFilters();
  // As the server writes it too: `?archived`, not `?archived=`.
  const search = searchOf(new URLSearchParams(address.search));
  // Ahead of the rows while they load, which `list` says.
  const asked = payGroupSearchOf(search);
  const loading = listed(search) !== listed(current);
  const selected = payGroupId !== undefined;
  const offered = [
    ...accountFilters(accounts, asked.accountId ?? list.accountId),
    legalEntityFilter(legalEntities),
    showArchived,
  ];
  const used = inUse(offered, payGroupFilterValues(list));

  // A Pay group's address still gets its page, which says it's not found.
  if (!selected && !held) {
    return (
      <main className="flex flex-1 flex-col p-6">
        <NoPayGroupsHeld />
      </main>
    );
  }

  return (
    <ListAndDetail
      noun={payGroupNoun}
      shows={selected ? "record" : "list"}
      selected={payGroupId}
      backHref={`/pay-groups${search}`}
      // With none to see, filtered or not, it says nothing of others'.
      {...(held && {
        search: {
          query: asked.query,
          onSearch: (typed: string) => address.change({ q: typed.trim() }),
          placeholder: "Pay group or Legal Entity",
        },
        filters: {
          offered,
          values: payGroupFilterValues(asked),
          onChange: address.change,
        },
      })}
      rows={payGroups.map((payGroup) => ({
        id: payGroup.id,
        href: `/pay-groups/${payGroup.id}${search}`,
        title: payGroup.name,
        details: [
          payGroup.legalEntity?.name ?? "Unknown Legal Entity",
          payFrequencyName(payGroup.frequency),
        ],
        badges: (
          <>
            <PayRunStatusBadge status={payGroup.latestStatus} />
            {payGroup.archived && <ArchivedBadge />}
          </>
        ),
      }))}
      loading={loading}
      empty={
        !held ? (
          <NoPayGroupsHeld />
        ) : list.query.trim() || used.length > 0 ? (
          <NoMatch
            noun={payGroupNoun}
            query={list.query}
            filters={used}
            onClear={() => address.change({ q: "", ...cleared(offered) })}
          />
        ) : (
          <NothingYet icon={UserGroupIcon} noun={payGroupNoun} />
        )
      }
      paging={{
        page,
        // Only while it loads: an address past the last page shows the last.
        asked: loading ? askedPageOf(search) : page,
        pages,
        size,
        total,
        href: (to) => pathname + searchForPage(search, to),
      }}
      renderLink={({ href, ...props }, { keepScroll }) => (
        <Link to={href} preventScrollReset={keepScroll} {...props} />
      )}
    >
      {(selected || payGroups.length > 0) && <Outlet />}
    </ListAndDetail>
  );
}
