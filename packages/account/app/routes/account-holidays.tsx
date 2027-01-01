import { recordActions } from "@poc/fga/react-router.server";
import { toastError } from "@poc/ui/components/sonner";
import { checkClosure } from "@poc/ui/lib/closure";
import { ClosuresAndHolidays } from "@poc/ui/patterns/closures-and-holidays";
import {
  invalidIn,
  toastSubmission,
  useEditingDays,
  useOwnFormAction,
} from "@poc/ui/react-router";
import { data, Form, redirect, useNavigate } from "react-router";

import { accountDataContext } from "../data/accounts.server";
import { invalid } from "../lib/account-form.server";
import { dayFailure, dayToasts } from "../lib/account-toasts";
import { keepListSearch, useListSearch } from "../lib/search";

import type { Route } from "./+types/account-holidays";

/**
 * The year a `:year` param names, the current year when there's none, or
 * a 404 for one that isn't four digits.
 */
function yearOf(param: string | undefined) {
  if (param === undefined) return new Date().getUTCFullYear();
  if (!/^\d{4}$/.test(param)) throw data(null, { status: 404 });
  return Number(param);
}

/**
 * The Account's Holidays tab in `:year`, the current year by default, the
 * years to offer (those it has Holidays, Closures or Worked Holidays in,
 * and this year, next year and the one shown), and whether they can be
 * changed: with `can_edit`, unless it's Archived. Not found if the User
 * may not view it.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const year = yearOf(params.year);
  const { can_edit } = await recordActions(context, `account:${params.id}`, [
    "can_edit",
  ]);
  const accounts = context.get(accountDataContext);
  const account = await accounts.findAccount(params.id);
  if (!account) throw data(null, { status: 404 });
  const holidays = await accounts.findAccountHolidays(params.id, year);
  if (!holidays) throw data(null, { status: 404 });
  const now = new Date().getUTCFullYear();
  return {
    holidays,
    years: [...new Set([...holidays.years, now, now + 1, year])].sort(
      (a, b) => a - b,
    ),
    editable: can_edit && !account.archived,
  };
}

/** Why each refusal can't be done, as its toast says, or the date's field. */
const refusals = {
  alreadyClosed: "it’s already a Closure",
  worked: "it’s a Worked Holiday",
  notClosed: "it’s no longer a Closure",
  alreadyWorked: "it’s already worked",
  closed: "it’s a Closure",
  notWorked: "it’s no longer worked",
  archived: "its Account was Archived",
} as const;

/** What a Closure's date is refused for, which the User can put right. */
const dateErrors: Partial<Record<keyof typeof refusals, string>> = {
  alreadyClosed: "It’s already a Closure",
  worked: "It’s a Worked Holiday",
};

/**
 * Changes the Account's days on the form's `date`, as its `intent` and `day`
 * say (`ClosuresAndHolidays`), if FGA, asked with `HIGHER_CONSISTENCY`, says
 * the User may edit it: adds or removes a Closure, or removes a Holiday, adding
 * a Worked Holiday, or restores it. Then it shows the tab at that date's year,
 * keeping only the list's search. A Closure refused for its date is a 400 with
 * its error and what was typed. Any other refusal is returned, for the
 * `clientAction` to say why, and the tab loads again, as it is now.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const { can_edit } = await recordActions(
    context,
    `account:${params.id}`,
    ["can_edit"],
    { mutation: true },
  );
  if (!can_edit) throw data(null, { status: 403 });

  const form = await request.formData();
  const {
    intent,
    day,
    date = "",
    name = "",
  } = Object.fromEntries(
    [...form].filter((entry): entry is [string, string] => {
      return typeof entry[1] === "string";
    }),
  );
  const adds = intent === "add" && day === "closure";
  const accounts = context.get(accountDataContext);
  const errors = checkClosure({ date });
  if (adds && errors.date) return invalid(errors, { date, name });
  const writes: Record<
    string,
    () => Promise<
      { ok: true } | { ok: false; failure: keyof typeof refusals | "notFound" }
    >
  > = {
    "add closure": () => accounts.addClosure(params.id, { date, name }),
    "remove closure": () => accounts.removeClosure(params.id, date),
    "remove holiday": () => accounts.addWorkedHoliday(params.id, date),
    "restore holiday": () => accounts.removeWorkedHoliday(params.id, date),
  };
  const write = writes[`${intent} ${day}`];
  if (!write || errors.date) throw data(null, { status: 400 });
  const written = await write();
  if (!written.ok) {
    const { failure } = written;
    if (failure === "notFound") throw data(null, { status: 404 });
    const error = adds && dateErrors[failure];
    return error
      ? invalid({ date: error }, { date, name })
      : { refused: refusals[failure] };
  }
  return redirect(
    `/accounts/${params.id}/holidays/${date.slice(0, 4)}${keepListSearch(
      new URL(request.url).search,
    )}`,
  );
}

/**
 * Says what it did once it's done, "Added Closure on 24 Dec 2026", or keeps
 * the tab as it was, with an error toast, if it fails. A refusal says why.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  // A clone, as the server action still has to read the body.
  const submitted = await request.clone().formData();
  const written = await toastSubmission(serverAction, request, dayToasts);
  if (written && "refused" in written) {
    toastError(`${dayFailure(submitted)}: ${written.refused}`);
  }
  return written;
}

/**
 * The Account's Holidays tab, at the Account's address plus `/holidays`
 * and, for another year than this, the year: its Country's Holidays for
 * one year, beside its Closures and Worked Holidays. An Account has no
 * Regions' Holidays (ADR 0063).
 */
export default function AccountHolidays({
  loaderData,
  actionData,
  params,
}: Route.ComponentProps) {
  const { holidays, years, editable } = loaderData;
  const { country, year, held, days } = holidays;
  const editing = useEditingDays();
  const action = useOwnFormAction();
  const search = useListSearch();
  const navigate = useNavigate();
  return (
    <section id="holidays">
      <ClosuresAndHolidays
        // A Closure half written is this Account's, not the next one opened.
        key={params.id}
        country={country}
        year={year}
        years={years}
        onYearChange={(to) =>
          void navigate(`/accounts/${params.id}/holidays/${to}${search}`)
        }
        held={held}
        days={days}
        editing={
          editable
            ? {
                ...editing,
                invalid: invalidIn(actionData),
                renderForm: ({ children, ...props }) => (
                  <Form method="post" action={action} {...props}>
                    {children}
                  </Form>
                ),
              }
            : undefined
        }
      />
    </section>
  );
}
