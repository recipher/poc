import { ArrowDownTrayIcon } from "@heroicons/react/20/solid";
import type { Result } from "@poc/db";
import {
  notPermittedStatus,
  notPermittedStatusText,
} from "@poc/fga/react-router.server";
import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { EmptyState } from "@poc/ui/components/empty-state";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { Pager } from "@poc/ui/components/pager";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { useId } from "react";
import { data, Form, Link, redirect, useNavigate } from "react-router";

import type { PersonDownloads as Found } from "../data/files.server";
import { askFiles } from "../lib/files-data.server";
import {
  askedOf,
  personDownloadsHref,
  type PersonDownloadsAsked,
} from "../lib/person-downloads";
import { counterpartyTypes } from "../lib/transfers";
import { ukTimeText } from "../lib/uk-time";

import type { Route } from "./+types/person-downloads";

/** Not permitted, as the App gate refuses, for anyone but an Administrator. */
function refuse(): never {
  throw data(null, {
    status: notPermittedStatus,
    statusText: notPermittedStatusText,
  });
}

function permitted<T>(answer: Result<T, "notPermitted">): T {
  return answer.ok ? answer.value : refuse();
}

/** The Downloads of the person the address names, if it names one. */
export async function loader({ url, context }: Route.LoaderArgs) {
  const { person: personId, ...asked } = askedOf(url.searchParams);
  if (!personId) {
    if (!(await askFiles(context, (files) => files.isAdministrator()))) {
      refuse();
    }
    return { asked, found: undefined };
  }
  const found = permitted(
    await askFiles(context, (files) =>
      files.personDownloads({ personId, ...asked }),
    ),
  );
  if (!found) throw data(null, { status: 404 });
  return { asked: { ...asked, person: personId }, found };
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

/** Where an Administrator looks up one person's Downloads. */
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

/** Whom an email that has been several people's means. */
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

/** One person, the dates to look between, and their Downloads. */
function Theirs({
  found: { person, downloads, page, pages },
  asked,
}: {
  found: Found;
  asked: PersonDownloadsAsked;
}) {
  const navigate = useNavigate();
  const { from, to } = asked;
  const change = (changed: PersonDownloadsAsked) =>
    navigate(personDownloadsHref({ ...asked, page: undefined, ...changed }), {
      preventScrollReset: true,
    });
  return (
    <section aria-labelledby="person" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="person" className="text-xl font-semibold">
            {person.name}
          </h2>
          <p className="text-sm text-muted-foreground">{person.email}</p>
        </div>
        <div className="flex gap-2">
          <DatePicker
            name="from"
            aria-label="From"
            placeholder="From"
            value={from ?? ""}
            max={to}
            onValueChange={(day) => change({ from: day || undefined })}
          />
          <DatePicker
            name="to"
            aria-label="To"
            placeholder="To"
            value={to ?? ""}
            min={from}
            onValueChange={(day) => change({ to: day || undefined })}
          />
        </div>
      </header>
      {downloads.length === 0 ? (
        <EmptyState icon={ArrowDownTrayIcon}>
          {from || to ? "No downloads between these dates." : "No downloads."}
        </EmptyState>
      ) : (
        <>
          <Table aria-label="Downloads">
            <TableHeader>
              <TableRow>
                <TableHead>File</TableHead>
                <TableHead>Transfer</TableHead>
                <TableHead>Side</TableHead>
                <TableHead>Time</TableHead>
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
            href={(to) => personDownloadsHref({ ...asked, page: to })}
            renderLink={({ href, ...props }) => <Link to={href} {...props} />}
          />
        </>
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
          to={`/transfers/${transfer.id}`}
          className="font-medium underline-offset-4 hover:underline"
        >
          {transfer.title ?? "Erased transfer"}
        </Link>
      </TableCell>
      <TableCell>
        {side === "operations_team"
          ? "Operations team"
          : counterpartyTypes[transfer.counterpartyType]}
        <span className="block text-muted-foreground">{email}</span>
      </TableCell>
      <TableCell>{ukTimeText(at)}</TableCell>
      <TableCell className="min-w-48 break-words whitespace-normal">
        {from.networkAddress ?? "No network address"}
        <span className="block text-muted-foreground">
          {from.browser ?? "No browser"}
        </span>
      </TableCell>
    </TableRow>
  );
}
