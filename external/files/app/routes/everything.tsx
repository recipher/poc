import { DocumentIcon } from "@heroicons/react/20/solid";
import { useNudges } from "@poc/nudge/react-router";
import { Pager } from "@poc/ui/components/pager";
import { NoMatch, NothingYet } from "@poc/ui/patterns/empty-state";
import { type Filter, Filters, inUse } from "@poc/ui/patterns/filters";
import {
  startTransition,
  useEffect,
  useOptimistic,
  useRef,
  useState,
} from "react";
import { Link, redirect, useFetcher, useNavigate } from "react-router";

import { EntriesTable } from "../components/entries-table";
import { FilterChoices } from "../components/filter-choices";
import { FilterHead } from "../components/filter-head";
import { ListLoading } from "../components/list-loading";
import { WordsSearch } from "../components/words-search";
import {
  columnNames,
  columnWords,
  everythingHref,
  everythingParams,
  filtersOf,
  type FilteredColumn,
  filterText,
  type Filters as Chosen,
  isFiltered,
  maxWordsLength,
  noFilters,
} from "../lib/everything";
import { askFiles } from "../lib/files-data.server";
import { askedPageOf, pageSize } from "../lib/list-page";
import { entryNoun } from "../lib/nouns";
import { yourFilesPath } from "../lib/your-files";

import type { Route } from "./+types/everything";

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
  const filters = filtersOf(url.searchParams);
  const listed = await askFiles(context, (files) =>
    files.listEverything({
      filters,
      words,
      page: askedPageOf(
        new URLSearchParams(typeof page === "string" ? { page } : {}),
      ),
    }),
  );
  return { words, filters, listed };
}

export const meta = () => [{ title: "Everything" }];

const columns = Object.keys(columnNames) as FilteredColumn[];

const searches: Partial<Record<FilteredColumn, string>> = {
  who: "Search by name or email",
  legalEntities: "Search by name",
};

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
  const { submit, data, state } = useFetcher<typeof action>();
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
  // Not when it's only asking again after a Nudge.
  const searching =
    words !== "" &&
    state !== "idle" &&
    !(
      data?.words === words &&
      data.listed.page === page &&
      everythingHref(data.filters) === at
    );
  const filterBy = (changed: Partial<Chosen>) =>
    startTransition(async () => {
      const next = { ...ticked, ...changed };
      setTicked(next);
      await navigate(everythingHref(next), {
        replace: true,
        preventScrollReset: true,
      });
    });
  const narrowed = words !== "" || isFiltered(filters);

  const choices = (column: FilteredColumn) => (
    <FilterChoices
      options={listed.options[column]}
      chosen={ticked[column]}
      onChange={(chosen) => filterBy({ [column]: chosen })}
      search={searches[column]}
    />
  );
  const offered = columns.map((column): Filter => ({
    kind: "other",
    names: [column],
    label: columnNames[column],
    chip: filterText(
      column,
      ticked[column].map(
        (value) =>
          listed.options[column].find((option) => option.value === value)
            ?.label ?? "Not found",
      ),
    ),
    control: choices(column),
  }));
  const region = useRef<HTMLElement>(null);

  return (
    <section
      ref={region}
      aria-label="Everything"
      tabIndex={-1}
      className="flex flex-col gap-4 outline-none"
    >
      <Filters
        noun={{ many: "everything" }}
        inHeads
        searchBox={
          <WordsSearch
            words={words}
            onSearch={(typed) =>
              setSearch({ words: typed.trim(), page: 1, at })
            }
            placeholder="Search by title, person or Legal Entity"
            maxLength={maxWordsLength}
          />
        }
        offered={offered}
        // Each chip has its own.
        values={{}}
        onChange={(cleared) =>
          filterBy(
            Object.fromEntries(Object.keys(cleared).map((name) => [name, []])),
          )
        }
      />
      <p role="status" className="sr-only">
        {narrowed && `${listed.found} found.`}
      </p>
      {!narrowed && listed.found === 0 ? (
        <NothingYet
          icon={DocumentIcon}
          noun={entryNoun}
          line="They appear here once someone sends files or asks for them."
        />
      ) : (
        <ListLoading
          label="Everything"
          params={everythingParams}
          searching={searching}
          // The line above says how many.
          result=""
        >
          <EntriesTable
            label="Everything"
            entries={listed.entries}
            head={(column) => (
              <FilterHead
                label={columnNames[column]}
                inWords={columnWords[column]}
                chosen={ticked[column].length}
              >
                {choices(column)}
              </FilterHead>
            )}
          />
          {listed.found === 0 && (
            <NoMatch
              noun={entryNoun}
              query={words}
              filters={inUse(offered, {})}
              onClear={() => {
                // Its button is about to go.
                region.current?.focus();
                setSearch({ words: "", page: 1, at });
                filterBy(noFilters);
              }}
            />
          )}
          <Pager
            page={listed.page}
            pages={listed.pages}
            size={pageSize}
            total={listed.found}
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
        </ListLoading>
      )}
    </section>
  );
}
