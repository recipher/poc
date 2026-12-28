import { CheckCircleIcon } from "@heroicons/react/20/solid";
import { useNudges } from "@poc/nudge/react-router";
import { Button } from "@poc/ui/components/button";
import { EmptyState } from "@poc/ui/components/empty-state";
import { Pager } from "@poc/ui/components/pager";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { Link, redirect, useSearchParams } from "react-router";

import { CounterpartyLink } from "../components/record-link";
import type { Entry, Mistake, ToDo as ToDoLists } from "../data/files.server";
import { entryName, entryPath } from "../lib/everything";
import { kindsText } from "../lib/file-kinds";
import { askFiles } from "../lib/files-data.server";
import { askedPageOf, listPageHref } from "../lib/list-page";
import { type ToDoGroup, toDoGroups } from "../lib/to-do";
import { ukTimeText } from "../lib/uk-time";
import { yourFilesPath } from "../lib/your-files";

import type { Route } from "./+types/to-do";

const groups = Object.keys(toDoGroups) as ToDoGroup[];

/**
 * What needs doing by our staff, each group at its own page. Anyone else has
 * the one page of their own.
 */
export function loader({ url, context }: Route.LoaderArgs) {
  return askFiles(context, async (files) => {
    if (!(await files.isStaff())) throw redirect(yourFilesPath);
    return files.readToDo(
      Object.fromEntries(
        groups.map((group) => [
          group,
          askedPageOf(url.searchParams, toDoGroups[group].param),
        ]),
      ),
    );
  });
}

export const meta = () => [{ title: "Files" }];

/** Where Files opens for our staff: what needs doing, the most urgent first. */
export default function ToDo({ loaderData }: Route.ComponentProps) {
  // Any may bring something to do, or take it away.
  useNudges({ kinds: ["transfer", "file-request"] });
  const shown = groups.filter((group) => loaderData[group].found > 0);
  if (shown.length === 0) {
    return (
      <EmptyState icon={CheckCircleIcon}>Nothing needs you now.</EmptyState>
    );
  }
  return (
    <div className="flex max-w-5xl flex-col gap-8">
      {shown.map((group) => (
        <Group key={group} group={group} listed={loaderData[group]} />
      ))}
    </div>
  );
}

function Group({
  group,
  listed: { entries, found, page, pages },
}: {
  group: ToDoGroup;
  listed: ToDoLists[ToDoGroup];
}) {
  const [search] = useSearchParams();
  const { heading, param } = toDoGroups[group];
  return (
    <section aria-labelledby={param} className="flex flex-col gap-2">
      <h2 id={param} className="font-medium">
        {heading} <span className="text-muted-foreground">{found}</span>
      </h2>
      <ul className="divide-y rounded-md border">
        {entries.map((entry) => (
          <Item
            key={entry.id}
            entry={entry}
            {...("asks" in entry
              ? saysOfMistake(entry)
              : saysOf[group as keyof typeof saysOf](entry))}
          />
        ))}
      </ul>
      {pages > 1 && (
        <Pager
          label={`Pages of ${heading}`}
          page={page}
          pages={pages}
          href={(to) => listPageHref("/", search, param, to)}
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
      )}
    </section>
  );
}

/** What an item says beside its Counterparty and title. */
interface Says {
  when: string;
  action: string;
  urgent?: boolean;
}

const sent = ({ at }: Entry) => `Sent ${ukTimeText(at)}`;

/** What's been said of a possible mistake, or hasn't yet. */
function saysOfMistake({ asks, since, left, cannotConfirm }: Mistake): Says {
  const when = ukTimeText(since);
  switch (asks) {
    case "answer":
      return {
        when: `Reported as not for them ${when}`,
        action: "Answer",
        urgent: true,
      };
    case "delete":
      return {
        when: `Not meant for you, since ${when}`,
        action: "Delete your copies",
        urgent: true,
      };
    case "copies":
      return {
        when:
          cannotConfirm > 0
            ? `${people(cannotConfirm)} can’t confirm they deleted their copies`
            : `${people(left)} still to confirm they deleted their copies`,
        action: "See who",
        urgent: cannotConfirm > 0,
      };
  }
}

const people = (count: number) =>
  count === 1 ? "1 person" : `${count} people`;

const saysOf: Record<Exclude<ToDoGroup, "mistakes">, (entry: Entry) => Says> = {
  needTeam: (entry) => ({ when: sent(entry), action: "Give to a team" }),
  newFiles: (entry) => ({ when: sent(entry), action: "Open" }),
  fileRequests: ({ shown, lastDay }) =>
    shown.includes("answered")
      ? { when: "Files received", action: "Check and complete" }
      : {
          when: lastDay ? `Was due ${formatDate(lastDay)}` : "",
          action: "Chase",
          urgent: true,
        },
  expiring: ({ lastDay }) => ({
    when: lastDay ? `Expires ${formatDate(lastDay)}` : "",
    action: "Open",
  }),
};

function Item({ entry, when, action, urgent }: { entry: Entry } & Says) {
  const name = entryName(entry);
  return (
    <li className="grid items-center gap-x-4 gap-y-1 px-4 py-3 text-sm sm:grid-cols-[12rem_minmax(0,1fr)_auto_10rem]">
      <CounterpartyLink counterparty={entry.counterparty} />
      <span className="min-w-0 break-words">
        {name}
        {entry.title !== null && (
          <span className="block text-muted-foreground">
            {kindsText(entry.kinds)}
          </span>
        )}
      </span>
      <span
        className={cn(
          "text-muted-foreground",
          urgent && "font-medium text-destructive",
        )}
      >
        {when}
      </span>
      <Button size="sm" variant={urgent ? "default" : "outline"} asChild>
        <Link to={entryPath(entry)} aria-label={`${action}: ${name}`}>
          {action}
        </Link>
      </Button>
    </li>
  );
}
