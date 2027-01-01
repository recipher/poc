import { ArrowUturnLeftIcon } from "@heroicons/react/20/solid";
import { useNudges } from "@poc/nudge/react-router";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { NothingYet } from "@poc/ui/patterns/empty-state";
import { Moment } from "@poc/ui/components/moment";
import { Pager } from "@poc/ui/components/pager";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { formatMoment, ukZone } from "@poc/ui/lib/moment";
import { Fragment } from "react";
import { Link } from "react-router";

import { CopiesList } from "../components/copies-list";
import { DownloadTimeline } from "../components/download-timeline";
import { ListLoading } from "../components/list-loading";
import { RecordLink } from "../components/record-link";
import type { Misdelivery, MisdeliveryPage } from "../data/files.server";
import { permitted } from "../lib/administrators.server";
import { entryPath, everythingHref, noFilters } from "../lib/everything";
import { kindsText } from "../lib/file-kinds";
import { askFiles } from "../lib/files-data.server";
import { askedPageOf, pageSize } from "../lib/list-page";
import { misdeliveriesHref, personText } from "../lib/misdeliveries";
import { mistakeReasons } from "../lib/mistakes";
import { misdeliveryNoun } from "../lib/nouns";

import type { Route } from "./+types/misdeliveries";

export async function loader({ url, context }: Route.LoaderArgs) {
  const listed = permitted(
    await askFiles(context, (files) =>
      files.listMisdeliveries(askedPageOf(url.searchParams)),
    ),
  );
  const id = url.searchParams.get("id");
  const opened = listed.misdeliveries.some((each) => each.id === id)
    ? permitted(await askFiles(context, (files) => files.readMisdelivery(id!)))
    : undefined;
  return { listed, opened };
}

/** Never what one held: the Shell passes the page's title on. */
export const meta = () => [{ title: "Misdeliveries" }];

export default function Misdeliveries({
  loaderData: { listed, opened },
}: Route.ComponentProps) {
  // What becomes one, is Reported, or has its copies dealt with.
  useNudges({ kinds: ["transfer"] });
  const { misdeliveries, page, pages, total, reported } = listed;
  return (
    <div className="flex flex-col gap-4">
      {reported > 0 && (
        <p className="text-sm">
          <Link
            to={everythingHref({ ...noFilters, statuses: ["reported"] })}
            className="font-medium underline underline-offset-4"
          >
            {reported === 1 ? "1 Transfer" : `${reported} Transfers`}
          </Link>{" "}
          reported as not for them, and waiting for an answer.
        </p>
      )}
      {misdeliveries.length === 0 ? (
        <NothingYet
          icon={ArrowUturnLeftIcon}
          noun={misdeliveryNoun}
          line="A Transfer appears here once it’s recalled or marked as a mistake."
        />
      ) : (
        <ListLoading label="Misdeliveries" params={["page"]}>
          <Table aria-label="Misdeliveries">
            <TableHeader>
              <TableRow>
                <TableHead>Since (UK time)</TableHead>
                <TableHead>Went to</TableHead>
                <TableHead>What</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Copies</TableHead>
                <TableHead>
                  <span className="sr-only">Details</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {misdeliveries.map((row) => {
                const open = row.id === opened?.id;
                return (
                  <Fragment key={row.id}>
                    <Row row={row} open={open} page={page} />
                    {open && (
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={6} className="whitespace-normal">
                          <Details misdelivery={opened} />
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
          <Pager
            page={page}
            pages={pages}
            size={pageSize}
            total={total}
            href={(to) => misdeliveriesHref(to)}
            renderLink={({ href, ...props }) => <Link to={href} {...props} />}
          />
        </ListLoading>
      )}
    </div>
  );
}

type Row = MisdeliveryPage["misdeliveries"][number];

function Row({ row, open, page }: { row: Row; open: boolean; page: number }) {
  const { id, at, direction, counterparty, operationsTeam } = row;
  const team = operationsTeam?.name ?? "No Operations team";
  const [from, to] =
    direction === "out" ? [team, counterparty.name] : [counterparty.name, team];
  return (
    <TableRow>
      <TableCell>
        <Moment at={at} uk="unlabelled" />
      </TableCell>
      <TableCell className="break-words whitespace-normal">
        <span className="font-medium">{to}</span>
        <span className="block text-muted-foreground">From {from}</span>
      </TableCell>
      <TableCell>{kindsText(row.kinds)}</TableCell>
      <TableCell>{mistakeReasons[row.reason]}</TableCell>
      <TableCell>
        <Copies row={row} />
      </TableCell>
      <TableCell className="text-right">
        <Button size="sm" variant="ghost" asChild>
          <Link
            to={misdeliveriesHref(page, open ? undefined : id)}
            preventScrollReset
            aria-expanded={open}
            aria-label={`${open ? "Close" : "Details of"} what went to ${to}, ${formatMoment(at, { zone: ukZone })} UK time`}
          >
            {open ? "Close" : "Details"}
          </Link>
        </Button>
      </TableCell>
    </TableRow>
  );
}

function Copies({ row: { people, done, toContact } }: { row: Row }) {
  if (people === 0) return "Never downloaded";
  if (done === people) return "All settled";
  return (
    <span className="flex flex-wrap gap-1">
      <Badge tone="progress">
        {done} of {people} settled
      </Badge>
      {toContact > 0 && <Badge tone="critical">{toContact} to contact</Badge>}
    </span>
  );
}

function Details({
  misdelivery: { id, title, copies, openers, moments },
}: {
  misdelivery: Misdelivery;
}) {
  return (
    <div className="grid gap-6 py-3 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-6">
        <section aria-labelledby="copies" className="flex flex-col gap-2">
          <h2 id="copies" className="font-medium">
            Who downloaded it
          </h2>
          <CopiesList
            id={id}
            copies={copies}
            settles
            // An Administrator sees its title until then.
            erased={title === null}
          />
        </section>
        <section aria-labelledby="openers" className="flex flex-col gap-2">
          <h2 id="openers" className="font-medium">
            Who could have opened it
          </h2>
          <dl className="flex flex-col gap-2">
            {openers.map(({ at, when, receiving }) => (
              <div key={when + at.toISOString()}>
                <dt className="text-muted-foreground">
                  {when}, <Moment at={at} uk />
                </dt>
                <dd className="break-words">
                  {receiving.map(personText).join(", ") || "Nobody"}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-muted-foreground">
            The timeline you download has the sending side’s people too.
          </p>
        </section>
      </div>
      <section
        aria-labelledby="timeline"
        className="flex min-w-0 flex-col gap-2"
      >
        <h2 id="timeline" className="font-medium">
          Timeline
        </h2>
        <ol className="flex flex-col gap-2 border-l pl-4">
          {moments.map(({ at, text, note }, i) => (
            <li key={i} className="flex flex-wrap gap-x-3">
              <Moment at={at} uk className="w-52 text-muted-foreground" />
              <span className="min-w-0 flex-1 basis-60 break-words">
                {text}
                {note && (
                  <span className="block whitespace-pre-wrap text-muted-foreground">
                    {note}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-2 flex flex-wrap items-center gap-4">
          <DownloadTimeline id={id} />
          <RecordLink to={entryPath({ kind: "transfer", id })}>
            Open Transfer
          </RecordLink>
        </div>
      </section>
    </div>
  );
}
