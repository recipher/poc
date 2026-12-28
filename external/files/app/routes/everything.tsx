import { DocumentIcon } from "@heroicons/react/20/solid";
import { useNudges } from "@poc/nudge/react-router";
import { Button } from "@poc/ui/components/button";
import { EmptyState } from "@poc/ui/components/empty-state";
import { Pager } from "@poc/ui/components/pager";
import { startTransition, useEffect, useOptimistic, useState } from "react";
import { Link, redirect, useFetcher, useNavigate } from "react-router";

import { EntriesTable } from "../components/entries-table";
import { FilterHead } from "../components/filter-head";
import { WordsSearch } from "../components/words-search";
import {
  columnNames,
  everythingHref,
  filtersOf,
  type FilteredColumn,
  type Filters,
  isFiltered,
  maxWordsLength,
  noFilters,
} from "../lib/everything";
import { askFiles } from "../lib/files-data.server";
import { askedPageOf } from "../lib/list-page";
import { yourFilesPath } from "../lib/your-files";

import type { Route } from "./+types/everything";

/** The page the address asks for of what our staff may see, as filtered. */
export function loader({ url, context }: Route.LoaderArgs) {
  const filters = filtersOf(url.searchParams);
  return askFiles(context, async (files) => {
    if (!(await files.isStaff())) throw redirect(yourFilesPath);
    return {
      filters,
      listed: await files.listEverything({
        filters,
        page: askedPageOf(url.searchParams),
      }),
    };
  });
}

/**
 * Searches it, as the address filters it: posted, though it changes nothing,
 * so that the words are never in an address (ADR 0117).
 */
export async function action({ request, url, context }: Route.ActionArgs) {
  const posted = await request.formData();
  const typed = posted.get("words");
  const words =
    typeof typed === "string" ? typed.trim().slice(0, maxWordsLength) : "";
  const page = posted.get("page");
  const listed = await askFiles(context, (files) =>
    files.listEverything({
      filters: filtersOf(url.searchParams),
      words,
      page: askedPageOf(
        new URLSearchParams(typeof page === "string" ? { page } : {}),
      ),
    }),
  );
  return { words, listed };
}

export const meta = () => [{ title: "Everything" }];

/** Which columns' choices are many enough to be searched for one. */
const searches: Partial<Record<FilteredColumn, string>> = {
  who: "Search by name or email",
  legalEntities: "Search by name",
};

/**
 * Every Transfer and File request the User may see, in one table, searched
 * and filtered from its headings. The filters and page are in the address,
 * but while there's a search, its page is kept here with its words.
 */
export default function Everything({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  // Any may be one it lists.
  useNudges({ kinds: ["transfer", "file-request"] });
  const { filters } = loaderData;
  const navigate = useNavigate();
  // What's ticked, before the server answers: the next box adds to it.
  const [ticked, setTicked] = useOptimistic(filters);
  const { submit, data } = useFetcher<typeof action>();
  const at = everythingHref(filters);
  const [search, setSearch] = useState({
    words: actionData?.words ?? "",
    page: 1,
    at,
  });
  const { words } = search;
  // Other filters start its pages again.
  const page = search.at === at ? search.page : 1;
  useEffect(() => {
    if (words === "") return;
    void submit(
      { words, page: String(page) },
      { method: "post", action: at, defaultShouldRevalidate: false },
    );
    // `loaderData` is new whenever a Nudge has it read again, which may have
    // changed what the search finds.
  }, [submit, words, page, at, loaderData]);

  const listed =
    (words !== "" && (data ?? actionData)?.listed) || loaderData.listed;
  const filterBy = (changed: Partial<Filters>) =>
    startTransition(async () => {
      const next = { ...ticked, ...changed };
      setTicked(next);
      await navigate(everythingHref(next), {
        replace: true,
        preventScrollReset: true,
      });
    });
  const narrowed = words !== "" || isFiltered(filters);

  return (
    <div className="flex flex-col gap-4">
      <WordsSearch
        words={words}
        onSearch={(typed) => setSearch({ words: typed.trim(), page: 1, at })}
        placeholder="Search by title, person or legal entity"
        maxLength={maxWordsLength}
      />
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {narrowed && `${listed.found} found.`}
      </p>
      {narrowed && (
        <Button
          variant="link"
          className="h-auto self-start p-0 underline"
          onClick={() => {
            setSearch({ words: "", page: 1, at });
            filterBy(noFilters);
          }}
        >
          Clear filters
        </Button>
      )}
      {!narrowed && listed.found === 0 ? (
        <EmptyState icon={DocumentIcon}>
          Nothing sent or asked for yet.
        </EmptyState>
      ) : (
        <>
          <EntriesTable
            label="Everything"
            entries={listed.entries}
            head={(column) => (
              <FilterHead
                label={columnNames[column]}
                options={listed.options[column]}
                chosen={ticked[column]}
                onChange={(chosen) => filterBy({ [column]: chosen })}
                search={searches[column]}
              />
            )}
          />
          {listed.found === 0 && (
            <p className="text-sm text-muted-foreground">Nothing matches.</p>
          )}
          <Pager
            page={listed.page}
            pages={listed.pages}
            href={(to) =>
              words === "" ? everythingHref(filters, to) : String(to)
            }
            renderLink={({ href, ...props }) =>
              words === "" ? (
                <Link to={href} {...props} />
              ) : (
                // Its address would show the page without the search.
                <button
                  type="button"
                  onClick={() => setSearch({ words, page: Number(href), at })}
                  {...props}
                />
              )
            }
          />
        </>
      )}
    </div>
  );
}
