import { PlusIcon } from "@heroicons/react/16/solid";
import { UsersIcon } from "@heroicons/react/20/solid";
import { Alert, AlertDescription } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import {
  ChangesTab,
  countryValue,
  rawValue,
  yesNo,
  type ChangeField,
} from "@poc/ui/patterns/changes-tab";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { NothingYet } from "@poc/ui/patterns/empty-state";
import { RecordHeader } from "@poc/ui/patterns/record-header";
import { submissionOf } from "@poc/ui/react-router";
import { Pager } from "@poc/ui/components/pager";
import { TabBar } from "@poc/ui/components/tab-bar";
import { type Country, countryName, isCountry } from "@poc/ui/lib/countries";
import { regionName, regionNoun } from "@poc/ui/lib/regions";
import { Form, Link, useFetcher, useLocation } from "react-router";

import type { NewPolicyData } from "../data/new-policy.server";
import type { PolicyPageData } from "../data/policy-page.server";
import { noneYetText } from "../lib/balance-text";
import { sumText } from "../lib/entitlement-text";
import { casesIn, casesText } from "../lib/cases";
import { leaveYearsText } from "../lib/leave-year-names";
import {
  amountText,
  entrySummary,
  familyNames,
  fullTimeWeekText,
  holidaysText,
  isFamily,
  timesheetText,
} from "../lib/policies";
import { leaveYearText, monthNames } from "../lib/leave-year-setting";
import { workerNoun } from "../lib/nouns";
import { policiesSearchFor, policiesSearchOf } from "../lib/policies-search";
import { type PolicyFormResult, refusalOf } from "../lib/policy-forms";
import { allowanceInFullText } from "../lib/steps-text";
import { sectionPaths } from "../lib/sections";
import { durationText } from "../lib/timesheet";
import { settingsOfChange } from "../lib/type-settings/index";
import { NewerTemplateNote } from "./newer-template";
import { CountryTemplateNote } from "./country-template-note";
import { NotReachedNote } from "./not-reached";
import { SetUpPolicy } from "./set-up-policy";
import { templateHref } from "../lib/template-table";
import { WarningNote } from "./policy-dialogs/dialog-parts";
import { PolicyGrid } from "./policy-grid";
import { TemplateComparison } from "./template-comparison";
import { atStart, inText, possessive } from "../lib/place-names";

function typeChangeValue(value: unknown, typeNames: Record<string, string>) {
  if (value === null) return "Not set here";
  if (value === "withdrawn") return "Withdrawn";
  const settings = settingsOfChange(value);
  if (!settings) return rawValue(value);
  const summary = entrySummary(
    settings,
    (id) => typeNames[id],
    // Its Steps too, as the old figures show nowhere else.
    allowanceInFullText,
  );
  // Each Case in full, in order, as a change to one, or their order, is.
  const listed = casesIn(settings);
  return listed
    ? `${summary}: ${casesText(listed.cases, listed.unit)}`
    : summary;
}

/**
 * What a Policy Change holds of its Leave year's start, as the Changes view
 * says it: a day and month, by each Worker's Start date, or "From the layer
 * above" when unset.
 */
function leaveYearChangeValue(value: unknown) {
  if (value === null) return "From the layer above";
  const { from, day, month, months } = (value ?? {}) as Record<string, unknown>;
  if (from === "startDate" && typeof months === "number") {
    return leaveYearText({ from, months });
  }
  return typeof day === "number" && typeof month === "number"
    ? leaveYearText({ day, month })
    : rawValue(value);
}

/**
 * What a Policy Change holds of its Holidays, as the Changes view says it:
 * Fixed, Floating into a Type, or "From the layer above" when unset.
 */
function holidaysChangeValue(
  value: unknown,
  typeNames: Record<string, string>,
) {
  if (value === null) return "From the layer above";
  const { kind, typeId } = (value ?? {}) as Record<string, unknown>;
  if (kind === "fixed") return holidaysText({ kind }, () => undefined);
  if (kind === "floating" && typeof typeId === "string") {
    return holidaysText({ kind, typeId }, (id) => typeNames[id]);
  }
  return rawValue(value);
}

/**
 * What a Policy Change holds of its Timesheet, as the Changes view says it:
 * Off, Optional, Required from a date, or "From the layer above" when blank.
 */
function timesheetChangeValue(value: unknown) {
  if (value === null) return "From the layer above";
  const { state, from } = (value ?? {}) as Record<string, unknown>;
  if (state === "off" || state === "optional") return timesheetText({ state });
  if (state === "required" && typeof from === "string") {
    return timesheetText({ state, from });
  }
  return rawValue(value);
}

/**
 * What a Policy Change holds of the template it was adopted from, as the
 * Changes view says it: "Chile’s template, version 1".
 */
function templateChangeValue(value: unknown) {
  if (value === null || value === undefined) return "No template";
  const { code, version } = value as Record<string, unknown>;
  return typeof code === "string" && typeof version === "number"
    ? `${atStart(possessive(isCountry(code) ? countryName(code) : regionName(code)))} template, version ${version}`
    : rawValue(value);
}

/** How the Changes view shows each field of a Policy's and a Type's Changes. */
function fieldsOf({
  country,
  typeNames,
  accountNames,
}: {
  /** The Policy's Country, for its word for a Region. */
  country: Country | null;
  typeNames: Record<string, string>;
  accountNames: Record<string, string>;
}): Record<string, ChangeField> {
  return {
    country: { label: "Country", format: countryValue },
    region: {
      label: regionNoun(country ?? undefined),
      format: (value) =>
        typeof value === "string" ? regionName(value) : rawValue(value),
    },
    accountId: {
      label: "Account",
      format: (value) =>
        typeof value === "string"
          ? (accountNames[value] ?? value)
          : rawValue(value),
    },
    leaveYear: { label: "Leave year starts", format: leaveYearChangeValue },
    // Two lines in a Change from before a Leave year could go by the Start
    // date.
    leaveYearDay: { label: "Leave year starts on day" },
    leaveYearMonth: {
      label: "Leave year starts in",
      format: (value) =>
        typeof value === "number" && monthNames[value - 1]
          ? monthNames[value - 1]
          : rawValue(value),
    },
    holidays: {
      label: "Holidays",
      format: (value) => holidaysChangeValue(value, typeNames),
    },
    timesheet: { label: "Timesheet", format: timesheetChangeValue },
    standardDay: {
      label: "Standard day",
      format: (value) =>
        value === null
          ? "From the layer above"
          : typeof value === "number"
            ? durationText(value)
            : rawValue(value),
    },
    fullTimeWeek: {
      label: "Full-time week",
      format: (value) => {
        if (value === null || value === undefined) {
          return "From the layer above";
        }
        const { days, minutes } = value as Record<string, unknown>;
        return typeof days === "number" && typeof minutes === "number"
          ? fullTimeWeekText({ days, minutes }, 0)
          : rawValue(value);
      },
    },
    template: { label: "Adopted from", format: templateChangeValue },
    templateDealtWith: {
      label: "Newer template dealt with",
      format: (value) =>
        value === null || value === undefined
          ? "None"
          : typeof value === "number"
            ? `Version ${value}`
            : rawValue(value),
    },
    name: { label: "Name" },
    family: {
      label: "Family",
      format: (value) =>
        isFamily(value) ? familyNames[value] : rawValue(value),
    },
    archived: { label: "Archived", format: yesNo },
    ...Object.fromEntries(
      Object.entries(typeNames).map(([id, name]) => [
        id,
        { label: name, format: (value) => typeChangeValue(value, typeNames) },
      ]),
    ),
  };
}

/** Removes an empty Policy, once asked, which adding it again revives. */
function RemovePolicy({ name }: { name: string }) {
  const fetcher = useFetcher<PolicyFormResult>();
  const { running, error } = submissionOf(fetcher);
  const record = `${possessive(name)} Policy`;
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" size="sm" aria-label={`Remove ${record}`}>
          Remove
        </Button>
      }
      verb="Remove"
      record={record}
      text={
        <p>
          It sets nothing, so nobody’s Time off changes. You can add it again.
        </p>
      }
      running={running}
      error={error ?? refusalOf(fetcher.data)}
      renderForm={({ children, ...props }) => (
        <fetcher.Form method="post" {...props}>
          <input type="hidden" name="intent" value="remove-policy" />
          <input type="hidden" name="name" value={name} />
          {children}
        </fetcher.Form>
      )}
    />
  );
}

/**
 * Where an Account's Policy for the whole Country hides what a Region's says
 * of a Type both set, on either's page: each of the others, opening it, with
 * the Types. A note, never a refusal; nothing where none is.
 */
function HiddenNote({
  policy,
  hidden,
  kept,
}: {
  policy: PolicyPageData["stack"][number];
  hidden: PolicyPageData["hidden"];
  /** The list's search, which a link to another Policy keeps. */
  kept: string;
}) {
  if (hidden.length === 0) return null;
  return (
    <WarningNote label="Hidden Types" className="my-3 max-w-4xl">
      <p>
        {policy.accountId === null
          ? `These Accounts’ Policies set Types this one sets too, so what it says of them doesn’t reach their Workers in ${inText(policy.name)}:`
          : "This Policy sets Types these Policies set too, so its Workers there don’t get what those say of them. Check it gives them no less:"}
      </p>
      <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4">
        {hidden.map(({ id, name, href, types }) => (
          <li key={id}>
            <Link to={href + kept} className="font-medium underline">
              {name}
            </Link>
            : {types.join(", ")}
          </li>
        ))}
      </ul>
    </WarningNote>
  );
}

/**
 * A Policy's page, at whichever layer: its heading, how many Workers it's
 * a layer of, what's new in its template since, then its grid, its Changes or
 * how it differs from its Country's or Region's template, where that has one,
 * and under the grid a Country or Region Policy's Account Policies and the
 * Workers under it, a page at a time, with
 * the Leave year each is in and their Entitlements, each opening that Worker
 * in Entitlements. An empty one can be set up in one go, or removed.
 */
export function PolicyPage({
  data,
  fresh,
}: {
  data: PolicyPageData;
  /** What setting it up starts from, where it sets nothing. */
  fresh?: NewPolicyData | undefined;
}) {
  const {
    stack,
    types,
    workers,
    workersPaging,
    accounts,
    notReached,
    hidden,
    replaces,
    removable,
    today,
    view,
    changes,
    comparable,
    comparison,
    newer,
  } = data;
  const policy = stack.at(-1)!;
  const { pathname, search } = useLocation();
  /** This page with what it's `asked`, and the list as it is. */
  const at = (asked?: Record<string, string>) =>
    pathname + policiesSearchFor(policiesSearchOf(search), asked);
  const kept = policiesSearchFor(policiesSearchOf(search));
  const isDefault = policy.country === null;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <RecordHeader
        title={policy.name}
        actions={
          removable && !comparison && <RemovePolicy name={policy.name} />
        }
        summary={
          <p>
            {workersPaging.total === 1
              ? "1 Worker"
              : `${workersPaging.total} Workers`}
            .{" "}
            {isDefault
              ? "Every Worker starts from this."
              : "Read left to right: each column is what a Type comes to once that Policy has had its say."}{" "}
            Allowance and Accrual changes apply to the whole open Leave year.
          </p>
        }
        details={[]}
      />
      {fresh && !changes && !comparison && (
        <Alert role="note" aria-label="Nothing set" className="max-w-4xl">
          <AlertDescription>
            This Policy sets nothing yet. Set it up in one go
            {fresh.template &&
              `, from ${possessive(policy.name)} template if you like`}
            .
          </AlertDescription>
          <div className="col-start-2 mt-2">
            <SetUpPolicy layer={fresh.layer} />
          </div>
        </Alert>
      )}
      {newer && <NewerTemplateNote name={policy.name} {...newer} />}
      <div>
        <TabBar
          label="This Policy"
          tabs={[
            { label: "Settings", href: at(), current: view === "settings" },
            {
              label: "Changes",
              href: at({ view: "changes" }),
              current: view === "changes",
            },
            ...(comparable
              ? [
                  {
                    label: "Template",
                    href: at({ view: "template" }),
                    current: view === "template",
                  },
                ]
              : []),
          ]}
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
        {!changes && !comparison && (
          <>
            <HiddenNote policy={policy} hidden={hidden} kept={kept} />
            <PolicyGrid
              stack={stack}
              types={types}
              today={today}
              notReached={notReached}
              replaces={replaces}
            />
          </>
        )}
      </div>
      {comparison ? (
        <TemplateComparison name={policy.name} {...comparison} />
      ) : changes ? (
        <ChangesTab
          changes={changes.changes}
          page={changes.page}
          pages={changes.pages}
          size={changes.size}
          total={changes.total}
          fields={fieldsOf({ country: policy.country, ...changes })}
          showArchiveFields
          href={(to) => at({ view: "changes", "changes-page": String(to) })}
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
      ) : (
        <>
          {accounts.length > 0 && (
            <section aria-labelledby="accounts-here">
              <h3 id="accounts-here" className="mb-1 text-sm font-medium">
                Accounts with a Policy of their own here
              </h3>
              <ul className="flex flex-wrap gap-2">
                {accounts.map((account) => (
                  <li key={account.id}>
                    <Button asChild variant="outline" size="sm">
                      <Link to={account.href + kept}>{account.name}</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby="workers-under">
            <h3 id="workers-under" className="mb-1 text-sm font-medium">
              Workers under this Policy
            </h3>
            {workers.length === 0 ? (
              <NothingYet icon={UsersIcon} noun={workerNoun} />
            ) : (
              <ul
                aria-labelledby="workers-under"
                className="max-w-4xl divide-y text-sm"
              >
                {workers.map((worker) => (
                  <li
                    key={worker.id}
                    className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2"
                  >
                    <Link
                      to={`${sectionPaths.entitlements}?worker=${worker.id}`}
                      className="w-48 font-medium hover:underline"
                    >
                      {worker.name}
                    </Link>
                    <span className="text-xs text-muted-foreground">
                      {worker.accountId
                        ? (worker.accountName ?? "Unknown Account")
                        : "Unallocated"}{" "}
                      ·{" "}
                      {isCountry(worker.country)
                        ? countryName(worker.country)
                        : worker.country}{" "}
                      · {leaveYearsText([worker.leaveYear])}
                    </span>
                    {worker.entitlements.length > 0 && (
                      <span className="flex flex-wrap gap-x-3 text-xs">
                        {worker.entitlements.map((its) => {
                          const { type, unit, entitlement, noneYet } = its;
                          const sum = noneYet
                            ? noneYetText(noneYet, unit)
                            : sumText(entitlement, unit);
                          return (
                            <span key={type.id}>
                              {type.name}{" "}
                              <strong className="font-medium tabular-nums">
                                {noneYet
                                  ? "None yet"
                                  : amountText(entitlement.days, unit)}
                              </strong>
                              {sum && (
                                <span className="text-muted-foreground">
                                  {" "}
                                  ({sum})
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {workersPaging.total > 0 && (
              <div className="mt-2 max-w-4xl">
                <Pager
                  label="Pages of Workers"
                  page={workersPaging.page}
                  pages={workersPaging.pages}
                  size={workersPaging.size}
                  total={workersPaging.total}
                  href={(to) => at({ "workers-page": String(to) })}
                  renderLink={({ href, ...props }) => (
                    <Link to={href} preventScrollReset {...props} />
                  )}
                />
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/**
 * A layer with no Policy: says so, with the Accounts a Region's won't reach,
 * and Add, which adds it (a Region's or an Account's with its Country's, if
 * need be), or revives a removed one, or setting it up in one go.
 */
export function NoPolicy({
  name,
  fresh,
}: {
  name: string;
  fresh: NewPolicyData | undefined;
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      <h2 className="text-xl font-semibold">
        No Policy for {inText(name)} yet
      </h2>
      <p className="text-sm text-muted-foreground">
        A new Policy starts empty and changes nothing until it sets a Type or a
        Leave year.
      </p>
      {fresh && (
        <>
          <CountryTemplateNote
            layer={fresh.layer}
            listed={fresh.listed}
            hasTemplate={fresh.countryHasTemplate}
          />
          <NotReachedNote listed={fresh.listed} region={fresh.layer} />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Form method="post">
          <input type="hidden" name="intent" value="add-policy" />
          <input type="hidden" name="name" value={name} />
          <Button type="submit" size="sm">
            <PlusIcon aria-hidden className="size-4" />
            Add
          </Button>
        </Form>
        {fresh && <SetUpPolicy layer={fresh.layer} />}
        {fresh?.template && (
          <Button asChild variant="ghost" size="sm">
            <Link to={templateHref(fresh.template)}>
              Read {possessive(name)} template
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}
