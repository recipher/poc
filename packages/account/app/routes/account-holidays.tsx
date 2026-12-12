import { recordActions } from "@poc/fga/react-router.server";
import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { formatDate, isDate } from "@poc/ui/lib/date";
import { data, redirect } from "react-router";

import { AccountHolidaysTab } from "../components/account-holidays";
import { accountDataContext } from "../data/accounts.server";
import { keepListSearch, useListSearch } from "../lib/search";
import { toastUnexpectedFailure } from "../lib/submission-toast";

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

/** Why each refusal can't be done, as its toast says. */
const refusals = {
  alreadyClosed: "it’s already a closure",
  worked: "it’s a worked holiday",
  notClosed: "it’s no longer a closure",
  alreadyWorked: "it’s already worked",
  closed: "it’s a closure",
  notWorked: "it’s no longer worked",
  archived: "its account was archived",
  noDate: "choose a date",
} as const;

/**
 * Changes the Account's days on the form's `date`, as its `intent` says,
 * if FGA, asked with `HIGHER_CONSISTENCY`, says the User may edit it:
 * `add` a Closure (with its optional `name`), `remove` one, `work` a
 * Holiday (a Worked Holiday on `date`) or `restore` it. Then it shows the
 * tab at that date's year, keeping only the list's search. A refusal, such
 * as a second Closure on one date, is returned, for the `clientAction` to
 * say why, and the tab loads again, as it is now.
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
  const intent = form.get("intent");
  const date = form.get("date");
  const name = form.get("name");
  if (
    intent !== "add" &&
    intent !== "remove" &&
    intent !== "work" &&
    intent !== "restore"
  ) {
    throw data(null, { status: 400 });
  }
  if (typeof date !== "string" || !isDate(date)) {
    return { refused: refusals.noDate };
  }
  const accounts = context.get(accountDataContext);
  const written =
    intent === "add"
      ? await accounts.addClosure(params.id, {
          date,
          name: typeof name === "string" ? name : null,
        })
      : intent === "remove"
        ? await accounts.removeClosure(params.id, date)
        : intent === "work"
          ? await accounts.addWorkedHoliday(params.id, date)
          : await accounts.removeWorkedHoliday(params.id, date);
  if (!written.ok) {
    if (written.failure === "notFound") throw data(null, { status: 404 });
    return { refused: refusals[written.failure] };
  }
  return redirect(
    `/accounts/${params.id}/holidays/${date.slice(0, 4)}${keepListSearch(
      new URL(request.url).search,
    )}`,
  );
}

/**
 * What a form's submission says in its toasts: what it does, and what to,
 * as "closure on 24 Dec 2026", or a Holiday by its name.
 */
function saying(form: FormData) {
  const intent = form.get("intent");
  const date = form.get("date");
  const holiday = form.get("holiday");
  const on =
    typeof date === "string" && isDate(date) ? ` on ${formatDate(date)}` : "";
  const what =
    typeof holiday === "string"
      ? holiday
      : `${intent === "add" || intent === "remove" ? "closure" : "holiday"}${on}`;
  const [verb, done] =
    intent === "add"
      ? ["add", "Added"]
      : intent === "restore"
        ? ["restore", "Restored"]
        : ["remove", "Removed"];
  return { failed: `Couldn’t ${verb} ${what}`, done: `${done} ${what}` };
}

/**
 * Says what it did once it's done, "Added closure on 24 Dec 2026", or keeps
 * the tab as it was, with an error toast, if it fails. A refusal says why.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  // A clone, as the server action still has to read the body.
  const said = saying(await request.clone().formData());
  const done = () => toastSuccess(said.done);
  const written = await toastUnexpectedFailure(async () => {
    try {
      const result = await serverAction();
      if (result instanceof Response && result.status < 400) done();
      return result;
    } catch (error) {
      if (error instanceof Response && error.status < 400) done();
      throw error;
    }
  }, said.failed);
  if (written && typeof written === "object" && "refused" in written) {
    toastError(`${said.failed}: ${written.refused}`);
  }
  return written;
}

/**
 * The Account's Holidays tab, at the Account's address plus `/holidays`
 * and, for another year than this, the year: its Country's Holidays for
 * one year, beside its Closures and Worked Holidays (`AccountHolidaysTab`).
 */
export default function AccountHolidays({
  loaderData,
  params,
}: Route.ComponentProps) {
  const { holidays, years, editable } = loaderData;
  const search = useListSearch();
  return (
    <AccountHolidaysTab
      holidays={holidays}
      years={years}
      editable={editable}
      yearTo={(year) => `/accounts/${params.id}/holidays/${year}${search}`}
    />
  );
}
