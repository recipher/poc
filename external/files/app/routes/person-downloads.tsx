import { ArrowDownTrayIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { DateRange } from "@poc/ui/components/date-range";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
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
import { formatDate } from "@poc/ui/lib/date";
import { NoMatch, NothingYet } from "@poc/ui/patterns/empty-state";
import { useId, useRef } from "react";
import { data, Form, Link, redirect, useNavigate } from "react-router";

import { ListLoading } from "../components/list-loading";
import type { PersonDownloads as Found } from "../data/files.server";
import { permitted, refuse } from "../lib/administrators.server";
import { askFiles } from "../lib/files-data.server";
import { pageSize } from "../lib/list-page";
import { downloadNoun } from "../lib/nouns";
import {
  askedOf,
  personDownloadsHref,
  type PersonDownloadsAsked,
} from "../lib/person-downloads";
import { counterpartyTypes, transferPath } from "../lib/transfers";

import type { Route } from "./+types/person-downloads";

export async function loader({ url, context }: Route.LoaderArgs) {
  const { person: userId, ...asked } = askedOf(url.searchParams);
  if (!userId) {
    if (!(await askFiles(context, (files) => files.isAdministrator()))) {
      refuse();
    }
    return { asked, found: undefined };
  }
  const found = permitted(
    await askFiles(context, (files) =>
      files.personDownloads({ userId, ...asked }),
    ),
  );
  if (!found) throw data(null, { status: 404 });
  return { asked: { ...asked, person: userId }, found };
}

/**
 * Finds a person by an email, posted so that it's never in an address, and
 * goes to their Downloads, between the dates already chosen.
 */
export async function action({ request, url, context }: Route.ActionArgs) {
  const typed = (await request.formData()).get("email");
  const email = typeof typed === "string" ? typed.trim() : "";
  const people = permitted(
    await askFiles(context, (files) => files.findPeople(email)),
  );
  if (!email) return { error: "Enter an email." };
  const [person, ...others] = people;
  if (!person) return { error: "Nobody has used Files with this email." };
  if (others.length > 0) return { people };
  const { from, to } = askedOf(url.searchParams);
  throw redirect(personDownloadsHref({ person: person.id, from, to }));
}

/** Never the person's name: the Shell passes the page's title on. */
export const meta = () => [{ title: "Downloads" }];

export default function PersonDownloads({
  loaderData: { asked, found },
  actionData,
}: Route.ComponentProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-6">
      <Form method="post" className="flex max-w-md items-start gap-2">
        <div className="flex-1">
          <FormField
            name="email"
            id={id}
            label="Email"
            hint="Any email they have had while using Files"
            error={actionData?.error}
          >
            {(control) => (
              <Input {...control} name="email" autoComplete="off" />
            )}
          </FormField>
        </div>
        {/* In line with the input, below its label. */}
        <Button type="submit" className="mt-5">
          Look up
        </Button>
      </Form>
      {actionData?.people && <Which people={actionData.people} asked={asked} />}
      {/* Nobody else's under an email that found nobody, or several. */}
      {!actionData && found && <Theirs found={found} asked={asked} />}
    </div>
  );
}

function Which({
  people,
  asked: { from, to },
}: {
  people: Found["person"][];
  asked: PersonDownloadsAsked;
}) {
  return (
    <section className="flex flex-col gap-2 text-sm">
      <p>More than one person has had this email.</p>
      <ul className="divide-y rounded-md border">
        {people.map(({ id, name, email }) => (
          <li key={id} className="px-3 py-2.5">
            <Link
              to={personDownloadsHref({ person: id, from, to })}
              className="font-medium underline-offset-4 hover:underline"
            >
              {name}
            </Link>
            <span className="block text-muted-foreground">
              {email} · {id}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const datesText = ({ from, to }: PersonDownloadsAsked) =>
  from && to
    ? `${formatDate(from)} to ${formatDate(to)}`
    : from
      ? `from ${formatDate(from)}`
      : `to ${formatDate(to!)}`;

function Theirs({
  found: { person, downloads, page, pages, total },
  asked,
}: {
  found: Found;
  asked: PersonDownloadsAsked;
}) {
  const navigate = useNavigate();
  const section = useRef<HTMLElement>(null);
  const { from, to } = asked;
  const change = (changed: PersonDownloadsAsked) =>
    navigate(personDownloadsHref({ ...asked, page: undefined, ...changed }), {
      replace: true,
      preventScrollReset: true,
    });
  return (
    <section
      ref={section}
      aria-labelledby="person"
      tabIndex={-1}
      className="flex flex-col gap-4 outline-none"
    >
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="person" className="text-xl font-semibold">
            {person.name}
          </h2>
          <p className="text-sm text-muted-foreground">{person.email}</p>
        </div>
        <div className="w-full sm:w-80">
          <DateRange
            size="sm"
            first={{
              name: "from",
              label: "Downloads from",
              placeholder: "From",
            }}
            last={{ name: "to", label: "Downloads to", placeholder: "To" }}
            value={{ first: from ?? "", last: to ?? "" }}
            onValueChange={({ first, last }) =>
              change({ from: first || undefined, to: last || undefined })
            }
          />
        </div>
      </header>
      {downloads.length === 0 ? (
        from || to ? (
          <NoMatch
            noun={downloadNoun}
            filters={[datesText({ from, to })]}
            onClear={() => {
              // Its button is about to go.
              section.current?.focus();
              void change({ from: undefined, to: undefined });
            }}
          />
        ) : (
          <NothingYet icon={ArrowDownTrayIcon} noun={downloadNoun} />
        )
      ) : (
        <ListLoading label="Downloads" params={["from", "to", "page"]}>
          <Table aria-label="Downloads">
            <TableHeader>
              <TableRow>
                <TableHead>File</TableHead>
                <TableHead>Transfer</TableHead>
                <TableHead>Side</TableHead>
                <TableHead>Downloaded (UK time)</TableHead>
                <TableHead>Network address and browser</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {downloads.map((download) => (
                <Row key={download.id} download={download} />
              ))}
            </TableBody>
          </Table>
          <Pager
            page={page}
            pages={pages}
            size={pageSize}
            total={total}
            href={(to) => personDownloadsHref({ ...asked, page: to })}
            renderLink={({ href, ...props }) => <Link to={href} {...props} />}
          />
        </ListLoading>
      )}
    </section>
  );
}

function Row({
  download: { file, transfer, side, email, at, from },
}: {
  download: Found["downloads"][number];
}) {
  return (
    <TableRow>
      <TableCell className="break-words whitespace-normal">
        {file ?? <span className="text-muted-foreground">Name erased</span>}
      </TableCell>
      <TableCell className="break-words whitespace-normal">
        <Link
          to={transferPath(transfer.id)}
          className="font-medium underline-offset-4 hover:underline"
        >
          {transfer.title ?? "Erased Transfer"}
        </Link>
      </TableCell>
      <TableCell>
        {side === "operations_team"
          ? "Operations team"
          : counterpartyTypes[transfer.counterpartyType]}
        <span className="block text-muted-foreground">{email}</span>
      </TableCell>
      <TableCell>
        <Moment at={at} uk="unlabelled" />
      </TableCell>
      <TableCell className="min-w-48 break-words whitespace-normal">
        {from.networkAddress ?? "No network address"}
        <span className="block text-muted-foreground">
          {from.browser ?? "No browser"}
        </span>
      </TableCell>
    </TableRow>
  );
}
