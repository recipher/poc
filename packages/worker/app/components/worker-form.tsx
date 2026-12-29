import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { Combobox, type ComboboxOption } from "@poc/ui/components/combobox";
import { CountrySelect } from "@poc/ui/components/country-select";
import { RegionSelect, regionField } from "@poc/ui/components/region-select";
import { Input } from "@poc/ui/components/input";
import { FormField, type FieldControl } from "@poc/ui/components/form-field";
import { FormSection } from "@poc/ui/components/form-section";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { countries, type Country } from "@poc/ui/lib/countries";
import { formatDate } from "@poc/ui/lib/date";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { useOwnerChange } from "@poc/ui/components/owner-change-dialog";
import { useState, type FormEvent, type ReactNode } from "react";
import { Form, Link, useNavigation, type To } from "react-router";

import { workerStatuses } from "../../db/values.ts";
import type { FoundWorker } from "../data/workers.server";
import { unknownCopy } from "../lib/copies";
import {
  mismatches,
  payGroupsFor,
  type PayGroupChoice,
} from "../lib/pay-groups";
import {
  checkWorker,
  workerFields,
  type WorkerDates,
  type WorkerField as Field,
} from "../lib/worker-checks";

/** What the action returns for a form that didn't validate. */
export type WorkerFormErrors = {
  errors: Partial<Record<Field, string>>;
  values: Record<string, string>;
};

type WorkerFormProps = {
  title: string;
  /** The Worker being edited, or nothing for a new one. */
  worker?: FoundWorker;
  /**
   * The Accounts it may be assigned to, by name, or, when the Account isn't
   * editable, its current one.
   */
  accounts: ComboboxOption[];
  /** Whether the User may change the email: read-only, still submitted, if not. */
  emailEditable?: boolean;
  /**
   * Whether saving a changed email asks New Owner or Same person first
   * (ADR 0042), sending the choice in `ownerChangeField`.
   */
  asksOwnerChange?: boolean;
  /** Whether the User may move it: its Account read-only, still submitted, if not. */
  accountEditable?: boolean;
  /**
   * Whether the User may change the Start date, Service date and Leaving
   * date: read-only, still submitted, if not, and a Service date they don't
   * have isn't shown.
   */
  datesEditable?: boolean;
  /** Whether an Account must be chosen, as for anyone but an Administrator. */
  accountRequired?: boolean;
  /** The Account a new Worker starts with, one of `accounts`. */
  accountId?: string;
  /**
   * The Pay groups an Administrator may choose among (`listPayGroups`), of
   * which it offers those that fit the Country and Account chosen. Without
   * them, as for anyone else, an edited Worker's Pay group is read-only,
   * and not sent, and a new Worker's isn't shown.
   */
  payGroups?: readonly PayGroupChoice[];
  /** The last submission's errors and input, if it didn't validate. */
  invalid?: WorkerFormErrors;
  cancelTo: To;
};

/** A line of help under each field, which an error replaces. */
const hints: Partial<Record<Field, string>> = {
  name: "As it appears on their contract",
  email: "The email they sign in with",
  location: "Town or city",
  role: "e.g. Site engineer",
  accountId: "Optional: who they work for",
  payGroupId: "Optional: who pays them, and when",
  startDate: "Their first working day",
  serviceDate:
    "Optional: the day their service counts from, if it’s before their start date. Some countries’ laws count earlier employers or education too. For credited years, count back from the start date: 1 Mar 2026 with 5 years credited is 1 Mar 2021. Work it out again if the start date is corrected.",
  leavingDate: "Optional: their last working day",
};

/** The Start date's hint for a Worker already here (ADR 0104). */
const correctedStartDate = `${hints.startDate}. Changing it may also change their Leave years and Balances in Time.`;

/** The hint of a field only their Account’s Owner or an Administrator may change. */
const notYours = "Only their Account’s Owner or an Administrator can change it";

/** The hint of a field only an Administrator may change. */
const onlyAdministrators = "Only an Administrator can change it";

/** A Worker's Pay group as its read-only field shows it. */
function payGroupLabel({ payGroupId, payGroup }: FoundWorker) {
  if (!payGroupId) return "None";
  if (!payGroup) return unknownCopy.payGroup;
  return `${payGroup.name}, ${payGroup.legalEntity?.legalName ?? unknownCopy.legalEntity}`;
}

/**
 * `worker`'s current Pay group as a choice, for when it isn't among those
 * offered, as for a Misassigned Worker or one the Copy doesn't know yet, so
 * an Administrator's save keeps it (the server allows an unchanged one):
 * marked if it or its Legal Entity is Archived, and if it doesn't fit the
 * form's new Country or Account (`mismatches`), which the server refuses
 * until it's changed or cleared. None if they have none.
 */
function currentPayGroup(
  worker: FoundWorker | undefined,
  edited: { country?: string; accountId: string | null },
): ComboboxOption[] {
  if (!worker?.payGroupId) return [];
  const legalEntity = worker.payGroup?.legalEntity;
  const misfit =
    legalEntity &&
    edited.country &&
    mismatches(legalEntity, worker, { ...edited, country: edited.country })
      .length > 0;
  return [
    {
      value: worker.payGroupId,
      label: `${payGroupLabel(worker)}${misfit ? " (doesn’t fit)" : ""}`,
      archived: worker.payGroup
        ? worker.payGroup.archived || legalEntity?.archived === true
        : undefined,
    },
  ];
}

/**
 * A Worker's every field, to add or edit one, in two sections. The browser
 * checks each field as the User leaves it; the server is the authority, and
 * its errors show the same way.
 */
export function WorkerForm({
  title,
  worker,
  accounts,
  emailEditable = true,
  asksOwnerChange = false,
  accountEditable = true,
  datesEditable = true,
  accountRequired = false,
  accountId: newAccountId,
  payGroups,
  invalid,
  cancelTo,
}: WorkerFormProps) {
  const ownerChange = useOwnerChange({
    asks: asksOwnerChange,
    current: worker?.email,
    field: "email",
  });
  const saving = useNavigation().state === "submitting";
  const checks = useInlineChecks({
    fields: workerFields,
    check: (values) =>
      checkWorker(values, {
        accountRequired,
        // An edit's dates out of order are refused on the one changed.
        saved: worker && {
          startDate: worker.startDate,
          serviceDate: worker.serviceDate,
          leavingDate: worker.leavingDate,
        },
      }),
    idPrefix: "worker",
    server: invalid,
  });
  const value = (field: Field) =>
    invalid
      ? invalid.values[field]
      : worker
        ? worker[field]
        : field === "accountId"
          ? newAccountId
          : undefined;
  const oneOf = <T extends string>(list: readonly T[], field: Field) =>
    list.find((item) => item === value(field));
  /** The country chosen, whose Regions the Region field offers. */
  const [country, setCountry] = useState(
    () => oneOf(countries, "country") as Country | undefined,
  );
  const region = regionField(country);

  /**
   * A text input. Its id and `autoComplete` don't look like personal info,
   * so browsers don't offer the User's own details for someone else's.
   */
  const text =
    (field: Field, props: React.ComponentProps<typeof Input> = {}) =>
    (control: FieldControl) => (
      <Input
        {...control}
        name={field}
        defaultValue={value(field) ?? ""}
        autoComplete={`off-worker-${field}`}
        required
        {...props}
      />
    );
  const row = (
    field: Field,
    label: string,
    control: (control: FieldControl) => ReactNode,
    hint = hints[field],
  ) => (
    <FormField
      {...checks.field(field)}
      label={label}
      hint={hint}
      children={control}
    />
  );
  /**
   * A date the User may not change, as the Worker saved it, still
   * submitted: "None" if there's none.
   */
  const readOnlyDate = (field: keyof WorkerDates, label: string) => {
    const saved = worker?.[field] ?? "";
    return row(
      field,
      label,
      (control) => (
        <>
          <input type="hidden" name={field} value={saved} />
          <Input
            {...control}
            value={saved ? formatDate(saved) : "None"}
            readOnly
          />
        </>
      ),
      notYours,
    );
  };
  /** The Account chosen, whose Legal Entities' Pay groups it offers. */
  const [accountId, setAccountId] = useState(
    () => value("accountId") ?? undefined,
  );
  /** The Pay group chosen, kept as the choices change. */
  const [payGroupId, setPayGroupId] = useState(
    () => value("payGroupId") ?? undefined,
  );
  const fitting: ComboboxOption[] = country
    ? payGroupsFor(payGroups ?? [], {
        country,
        accountId: accountId || null,
      }).map(({ id, name, legalEntity }) => ({
        value: id,
        label: `${name}, ${legalEntity.legalName}`,
      }))
    : [];
  const payGroupChoices = [
    ...currentPayGroup(worker, {
      country,
      accountId: accountId || null,
    }).filter(
      (current) => !fitting.some(({ value }) => value === current.value),
    ),
    ...fitting,
  ];

  /** Checks the form, then asks for an Owner change if it needs one. */
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    checks.form.onSubmit(event);
    ownerChange.onSubmit(event);
  };

  return (
    <>
      <Form
        method="post"
        className="flex max-w-2xl flex-col gap-6"
        {...checks.form}
        onSubmit={onSubmit}
      >
        <h2 className="text-xl font-semibold">{title}</h2>
        <FormSection title="Who they are">
          {row("name", "Name", text("name"))}
          {emailEditable
            ? row("email", "Email", text("email", { type: "email" }))
            : row(
                "email",
                "Email",
                text("email", { type: "email", readOnly: true }),
                notYours,
              )}
          {row("country", "Country", (control) => (
            <CountrySelect
              {...control}
              name="country"
              defaultValue={oneOf(countries, "country") as Country | undefined}
              required
              className="w-full"
              onValueChange={setCountry}
            />
          ))}
          {row(
            "region",
            region.label,
            (control) => (
              <RegionSelect
                {...control}
                name="region"
                country={country}
                defaultValue={value("region")}
                className="w-full"
              />
            ),
            region.hint,
          )}
          {row("location", "Location", text("location"))}
        </FormSection>
        <FormSection title="Their work">
          {row("role", "Role", text("role"))}
          {row("status", "Status", (control) => (
            <Select
              name="status"
              defaultValue={oneOf(workerStatuses, "status")}
              required
            >
              <SelectTrigger {...control} className="w-full">
                <SelectValue placeholder="Choose a status" />
              </SelectTrigger>
              <SelectContent>
                {workerStatuses.map((status) => (
                  <SelectItem key={status} value={status}>
                    {status}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}
          {accountEditable
            ? row(
                "accountId",
                "Account",
                (control) => (
                  <Combobox
                    {...control}
                    name="accountId"
                    options={accounts}
                    none={accountRequired ? "Choose an account" : "No account"}
                    searchPlaceholder="Search accounts"
                    defaultValue={accountId}
                    onValueChange={setAccountId}
                    className="w-full"
                  />
                ),
                accountRequired ? "Who they work for" : hints.accountId,
              )
            : row(
                "accountId",
                "Account",
                (control) => (
                  <>
                    <input type="hidden" name="accountId" value={accountId} />
                    <Input
                      {...control}
                      value={
                        accounts.find((account) => account.value === accountId)
                          ?.label ?? "No account"
                      }
                      readOnly
                    />
                  </>
                ),
                notYours,
              )}
          {payGroups
            ? row(
                "payGroupId",
                "Pay group",
                (control) => (
                  <Combobox
                    {...control}
                    // A new Country or Account offers other choices, keeping
                    // the one chosen only if it's still among them, as the
                    // Worker's current one always is.
                    key={`${country}:${accountId}`}
                    name="payGroupId"
                    options={payGroupChoices}
                    none="None"
                    searchPlaceholder="Search pay groups"
                    defaultValue={payGroupId}
                    onValueChange={setPayGroupId}
                    className="w-full"
                  />
                ),
                hints.payGroupId,
              )
            : worker &&
              row(
                "payGroupId",
                "Pay group",
                (control) => (
                  <Input {...control} value={payGroupLabel(worker)} readOnly />
                ),
                onlyAdministrators,
              )}
          {datesEditable ? (
            <>
              {row(
                "startDate",
                "Start date",
                (control) => (
                  <DatePicker
                    {...control}
                    name="startDate"
                    defaultValue={value("startDate") ?? ""}
                    required
                    className="w-full"
                  />
                ),
                worker ? correctedStartDate : hints.startDate,
              )}
              {row("serviceDate", "Service date", (control) => (
                <DatePicker
                  {...control}
                  name="serviceDate"
                  defaultValue={value("serviceDate") ?? ""}
                  className="w-full"
                />
              ))}
              {row("leavingDate", "Leaving date", (control) => (
                <DatePicker
                  {...control}
                  name="leavingDate"
                  defaultValue={value("leavingDate") ?? ""}
                  className="w-full"
                />
              ))}
            </>
          ) : (
            <>
              {readOnlyDate("startDate", "Start date")}
              {worker?.serviceDate &&
                readOnlyDate("serviceDate", "Service date")}
              {readOnlyDate("leavingDate", "Leaving date")}
            </>
          )}
        </FormSection>
        <div className="flex gap-2">
          <Button type="submit" disabled={saving}>
            {checks.toFix ? `Save (${checks.toFix} to fix)` : "Save"}
          </Button>
          <Button variant="outline" asChild>
            <Link to={cancelTo}>Cancel</Link>
          </Button>
        </div>
      </Form>
      {/* Outside the form, so its events don't reach the form's checks. */}
      {ownerChange.dialog}
    </>
  );
}
