// PROTOTYPE: throwaway. Lives on the prototype/inline-errors branch only.
//
// Question: what should inline errors on a form look like, and when should
// they appear? Five variants of the Worker form, switchable with ?variant=,
// on the real /workers/new and /workers/:id/edit routes. The real action
// still validates and saves; B–E also check in the browser first, with a
// rough copy of the zod rules, and show the server's errors (e.g. a taken
// email) the same way.
import {
  CheckCircleIcon,
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/16/solid";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  XCircleIcon,
} from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { Combobox, type ComboboxOption } from "@poc/ui/components/combobox";
import { CountrySelect } from "@poc/ui/components/country-select";
import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";
import { PrototypeSwitcher } from "@poc/ui/components/prototype-switcher";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { countries, type Country } from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import {
  Form,
  Link,
  useNavigation,
  useSearchParams,
  type To,
} from "react-router";

import { workerStatuses } from "../../db/values.ts";
import type { Worker } from "../data/workers.server";
import { WorkerForm, type WorkerFormErrors } from "./worker-form";

type Props = {
  title: string;
  worker?: Worker;
  accounts: ComboboxOption[];
  invalid?: WorkerFormErrors;
  cancelTo: To;
};

const variants = [
  { key: "A", name: "Today: browser bubbles, then server" },
  { key: "B", name: "Error summary on submit" },
  { key: "C", name: "Live: on blur, clears as you type" },
  { key: "D", name: "Quiet: bubbles + issue stepper" },
  { key: "E", name: "Hint becomes error, sections" },
] as const;

/** Mounts the variant `?variant=` names, and the switcher in dev. */
export function WorkerFormPrototype(props: Props) {
  const [params, setParams] = useSearchParams();
  const current = params.get("variant") ?? "A";
  const Variant =
    { A: WorkerForm, B: VariantB, C: VariantC, D: VariantD, E: VariantE }[
      current
    ] ?? WorkerForm;
  return (
    <>
      {/* Keyed so switching starts each variant from a clean slate. */}
      <Variant key={current} {...props} />
      {import.meta.env.DEV && (
        <PrototypeSwitcher
          variants={variants}
          current={current}
          onChange={(key) =>
            setParams(
              (p) => {
                p.set("variant", key);
                return p;
              },
              { replace: true, preventScrollReset: true },
            )
          }
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Shared plumbing: the fields, a rough client-side copy of the rules, and the
// controls. Layout is each variant's own.

const fields = [
  "name",
  "role",
  "accountId",
  "location",
  "status",
  "country",
  "email",
  "startDate",
] as const;
type Field = (typeof fields)[number];
type Errors = Partial<Record<Field, string>>;

const labels: Record<Field, string> = {
  name: "Name",
  role: "Role",
  accountId: "Account",
  location: "Location",
  status: "Status",
  country: "Country",
  email: "Email",
  startDate: "Start date",
};

const hints: Partial<Record<Field, string>> = {
  name: "As it appears on their contract",
  role: "e.g. Site engineer",
  accountId: "Optional: who they work for",
  location: "Town or city",
  email: "We'll send their invite here",
  startDate: "Their first working day",
};

const isField = (name: string): name is Field =>
  (fields as readonly string[]).includes(name);

/** Roughly what `workerInput` says, so the browser can say it first. */
function check(values: Record<string, string>): Errors {
  const errors: Errors = {};
  const blank = (f: Field) => !(values[f] ?? "").trim();
  if (blank("name")) errors.name = "Enter a name";
  if (blank("role")) errors.role = "Enter a role";
  if (blank("location")) errors.location = "Enter a location";
  if (blank("status")) errors.status = "Choose a status";
  if (blank("country")) errors.country = "Choose a country";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((values.email ?? "").trim()))
    errors.email = "Enter a valid email";
  const date = values.startDate ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))
    errors.startDate = "Enter a real date";
  return errors;
}

const read = (form: HTMLFormElement) =>
  Object.fromEntries(new FormData(form)) as Record<string, string>;

const firstOf = (errors: Errors) => fields.find((f) => errors[f]);

/**
 * Each control's id. Browsers guess what to autofill partly from ids like
 * "name" and "email", so these don't look like personal info.
 */
const idOf = (field: Field) => `worker-${field}`;
const fieldOfId = (id: string) => id.replace(/^worker-/, "");
const focus = (field: Field) => {
  const el = document.getElementById(idOf(field));
  el?.focus();
  el?.scrollIntoView({ block: "center", behavior: "smooth" });
};

/** The field an event came from, by its control's name or id. */
function fieldOf(event: SyntheticEvent) {
  const el = event.target as HTMLElement & { name?: string };
  const name = el.name || fieldOfId(el.id || el.closest("[id]")?.id || "");
  return isField(name) ? name : undefined;
}

/** The errors to show, starting from the server's, reset when it answers. */
function useErrors(invalid: WorkerFormErrors | undefined) {
  const [errors, setErrors] = useState<Errors>(invalid?.errors ?? {});
  const [seen, setSeen] = useState(invalid);
  if (seen !== invalid) {
    setSeen(invalid);
    setErrors(invalid?.errors ?? {});
  }
  return [errors, setErrors] as const;
}

/** Each field's control, as the real form has it. */
function useControls({ worker, accounts, invalid }: Props) {
  const value = (field: Field) =>
    invalid ? invalid.values[field] : worker?.[field];
  const oneOf = <T extends string>(list: readonly T[], field: Field) =>
    list.find((item) => item === value(field));

  return (
    field: Field,
    aria: { "aria-invalid"?: boolean; "aria-describedby"?: string },
    className?: string,
  ): ReactNode => {
    const text = (props: React.ComponentProps<typeof Input>) => (
      <Input
        id={idOf(field)}
        name={field}
        defaultValue={value(field) ?? ""}
        // Not "off", which Chrome and Edge ignore on fields they think are
        // personal info: a token they don't know, which they respect more.
        autoComplete={`off-worker-${field}`}
        className={className}
        {...aria}
        {...props}
      />
    );
    switch (field) {
      case "accountId":
        return (
          <Combobox
            id={idOf("accountId")}
            name="accountId"
            options={accounts}
            none="No account"
            searchPlaceholder="Search accounts"
            defaultValue={value("accountId") ?? undefined}
            className={cn("w-full", className)}
            {...aria}
          />
        );
      case "status":
        return (
          <Select name="status" defaultValue={oneOf(workerStatuses, "status")}>
            <SelectTrigger
              id={idOf("status")}
              className={cn("w-full", className)}
              {...aria}
            >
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
        );
      case "country":
        return (
          <CountrySelect
            id={idOf("country")}
            name="country"
            defaultValue={oneOf(countries, "country") as Country | undefined}
            className={cn("w-full", className)}
            {...aria}
          />
        );
      case "email":
        return text({ type: "email" });
      case "startDate":
        return text({ type: "date" });
      default:
        return text({});
    }
  };
}

function Actions({
  cancelTo,
  label = "Save",
}: {
  cancelTo: To;
  label?: string;
}) {
  const saving = useNavigation().state === "submitting";
  return (
    <div className="flex gap-2">
      <Button type="submit" disabled={saving}>
        {label}
      </Button>
      <Button variant="outline" asChild>
        <Link to={cancelTo}>Cancel</Link>
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// B: Error summary. Nothing until Save. Then a box at the top lists every
// problem as a link to its field and takes focus; each field repeats its
// error between label and control, with a red bar down the side. Errors
// stay put until the next Save (GOV.UK style).

function VariantB(props: Props) {
  const [errors, setErrors] = useErrors(props.invalid);
  const summary = useRef<HTMLDivElement>(null);
  const control = useControls(props);
  const problems = fields.filter((f) => errors[f]);

  useEffect(() => {
    if (problems.length) summary.current?.focus();
  }, [errors]); // eslint-disable-line react-hooks/exhaustive-deps

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const found = check(read(event.currentTarget));
    setErrors(found);
    if (firstOf(found)) event.preventDefault();
  };

  return (
    <Form
      method="post"
      noValidate
      onSubmit={onSubmit}
      className="flex max-w-md flex-col gap-5"
    >
      <h2 className="text-xl font-semibold">{props.title}</h2>
      {problems.length > 0 && (
        <div
          ref={summary}
          tabIndex={-1}
          role="alert"
          aria-labelledby="error-summary-title"
          className="rounded-md border-2 border-destructive p-4 outline-none focus:ring-3 focus:ring-destructive/30"
        >
          <h3
            id="error-summary-title"
            className="flex items-center gap-2 font-semibold"
          >
            <XCircleIcon className="size-5 text-destructive" />
            There{" "}
            {problems.length === 1
              ? "is a problem"
              : `are ${problems.length} problems`}
          </h3>
          <ul className="mt-2 flex flex-col gap-1 pl-7 text-sm">
            {problems.map((f) => (
              <li key={f}>
                <a
                  href={`#${idOf(f)}`}
                  onClick={(e) => {
                    e.preventDefault();
                    focus(f);
                  }}
                  className="font-medium text-destructive underline underline-offset-2"
                >
                  {errors[f]}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {fields.map((f) => (
        <div
          key={f}
          className={cn(
            "flex flex-col gap-1.5",
            errors[f] && "border-l-4 border-destructive pl-3",
          )}
        >
          <Label htmlFor={idOf(f)} className={cn(errors[f] && "font-semibold")}>
            {labels[f]}
          </Label>
          {errors[f] && (
            <p
              id={`${f}-error`}
              className="text-sm font-medium text-destructive"
            >
              <span className="sr-only">Error: </span>
              {errors[f]}
            </p>
          )}
          {control(
            f,
            errors[f]
              ? { "aria-invalid": true, "aria-describedby": `${f}-error` }
              : {},
          )}
        </div>
      ))}
      <Actions cancelTo={props.cancelTo} />
    </Form>
  );
}

// ---------------------------------------------------------------------------
// C: Live. A field is checked when you leave it ("punish late"); once it's
// wrong, it's rechecked on every keystroke so the error goes the moment it's
// fixed ("reward early"), and a tick says so. Save checks everything and
// jumps to the first problem. Space under each field is reserved, so nothing
// jumps about.

function VariantC(props: Props) {
  const [errors, setErrors] = useErrors(props.invalid);
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const form = useRef<HTMLFormElement>(null);
  const control = useControls(props);

  /** Rechecks the fields given, after the control has settled. */
  const recheck = (only: (f: Field) => boolean) =>
    setTimeout(() => {
      if (!form.current) return;
      const found = check(read(form.current));
      setErrors((was) => {
        const next = { ...was };
        for (const f of fields) if (only(f)) next[f] = found[f];
        return next;
      });
    });

  const onBlur = (event: SyntheticEvent) => {
    const f = fieldOf(event);
    if (!f) return;
    setTouched((t) => ({ ...t, [f]: true }));
    recheck((g) => g === f);
  };
  // Anything already wrong is rechecked as you go.
  const onEdit = () =>
    recheck((f) => Boolean(errors[f]) || Boolean(touched[f]));

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const found = check(read(event.currentTarget));
    setErrors((was) => ({ ...found, email: found.email ?? was.email }));
    setTouched(Object.fromEntries(fields.map((f) => [f, true])));
    const first = firstOf(found);
    if (first) {
      event.preventDefault();
      focus(first);
    }
  };

  return (
    <Form
      ref={form}
      method="post"
      noValidate
      onSubmit={onSubmit}
      onBlur={onBlur}
      onChange={onEdit}
      onKeyUp={onEdit}
      onClick={onEdit}
      className="flex max-w-md flex-col gap-1"
    >
      <h2 className="mb-3 text-xl font-semibold">{props.title}</h2>
      {fields.map((f) => {
        const ok = touched[f] && !errors[f] && f !== "accountId";
        return (
          <div key={f} className="flex flex-col gap-2">
            <Label htmlFor={idOf(f)}>{labels[f]}</Label>
            <div className="relative">
              {control(
                f,
                errors[f]
                  ? { "aria-invalid": true, "aria-describedby": `${f}-error` }
                  : {},
                cn(
                  ok && "border-emerald-600 dark:border-emerald-500",
                  (f === "name" ||
                    f === "role" ||
                    f === "location" ||
                    f === "email") &&
                    "pr-8",
                ),
              )}
              {ok &&
                (f === "name" ||
                  f === "role" ||
                  f === "location" ||
                  f === "email") && (
                  <CheckCircleIcon className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-emerald-600" />
                )}
            </div>
            <p
              id={`${f}-error`}
              aria-live="polite"
              className="flex min-h-5 items-center gap-1 text-sm text-destructive"
            >
              {errors[f] && (
                <>
                  <ExclamationCircleIcon className="size-4 shrink-0" />
                  {errors[f]}
                </>
              )}
            </p>
          </div>
        );
      })}
      <div className="mt-2">
        <Actions cancelTo={props.cancelTo} />
      </div>
    </Form>
  );
}

// ---------------------------------------------------------------------------
// D: Quiet. On Save, problem fields turn red with a warning icon, but the
// words only appear in a bubble while the field is focused or hovered, so the
// form keeps its shape. A sticky bar at the top counts the problems and steps
// through them with ↑ ↓. Each clears as soon as it's fixed.

function VariantD(props: Props) {
  const [errors, setErrors] = useErrors(props.invalid);
  const [at, setAt] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const control = useControls(props);
  const problems = fields.filter((f) => errors[f]);

  const onEdit = () =>
    setTimeout(() => {
      if (!form.current) return;
      const found = check(read(form.current));
      // Only ever clears here: new problems wait for Save.
      setErrors((was) => {
        const next: Errors = {};
        for (const f of fields)
          if (was[f] && (found[f] || f === "email"))
            next[f] = found[f] ?? was[f];
        return next;
      });
    });

  const go = (by: number) => {
    if (!problems.length) return;
    const next = (at + by + problems.length) % problems.length;
    setAt(next);
    focus(problems[next]);
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const found = check(read(event.currentTarget));
    setErrors(found);
    const first = firstOf(found);
    if (first) {
      event.preventDefault();
      setAt(0);
      focus(first);
    }
  };

  return (
    <Form
      ref={form}
      method="post"
      noValidate
      onSubmit={onSubmit}
      onChange={onEdit}
      onKeyUp={onEdit}
      onClick={onEdit}
      className="flex max-w-md flex-col gap-3"
    >
      <div className="sticky top-0 z-20 -mx-2 flex items-center justify-between gap-2 bg-background/95 px-2 py-2 backdrop-blur">
        <h2 className="text-xl font-semibold">{props.title}</h2>
        {problems.length > 0 && (
          <div
            role="status"
            className="flex items-center gap-1 rounded-full bg-destructive/10 py-0.5 pr-1 pl-3 text-sm font-medium text-destructive"
          >
            <ExclamationTriangleIcon className="size-4" />
            {problems.length} to fix
            <button
              type="button"
              aria-label="Previous problem"
              onClick={() => go(-1)}
              className="rounded-full p-0.5 hover:bg-destructive/15"
            >
              <ChevronUpIcon className="size-5" />
            </button>
            <button
              type="button"
              aria-label="Next problem"
              onClick={() => go(1)}
              className="rounded-full p-0.5 hover:bg-destructive/15"
            >
              <ChevronDownIcon className="size-5" />
            </button>
          </div>
        )}
      </div>
      {fields.map((f) => (
        <div key={f} className="grid grid-cols-[7rem_1fr] items-center gap-3">
          <Label
            htmlFor={idOf(f)}
            className={cn(
              "justify-end text-right",
              errors[f] && "text-destructive",
            )}
          >
            {labels[f]}
          </Label>
          <div className="group relative">
            {control(
              f,
              errors[f]
                ? { "aria-invalid": true, "aria-describedby": `${f}-error` }
                : {},
              errors[f] ? "pr-8" : undefined,
            )}
            {errors[f] && (
              <>
                <ExclamationTriangleIcon
                  className={cn(
                    "pointer-events-none absolute top-1/2 size-4 -translate-y-1/2 text-destructive",
                    // Selects keep their chevron on the right.
                    ["accountId", "status", "country"].includes(f)
                      ? "right-8"
                      : "right-2.5",
                  )}
                />
                <p
                  id={`${f}-error`}
                  role="tooltip"
                  className="absolute top-full left-0 z-10 mt-1.5 hidden rounded-md bg-destructive px-2.5 py-1 text-xs font-medium text-white shadow-md group-focus-within:block group-hover:block before:absolute before:-top-1 before:left-4 before:size-2 before:rotate-45 before:bg-destructive"
                >
                  {errors[f]}
                </p>
              </>
            )}
          </div>
        </div>
      ))}
      <div className="grid grid-cols-[7rem_1fr] gap-3 pt-2">
        <span />
        <Actions cancelTo={props.cancelTo} />
      </div>
    </Form>
  );
}

// ---------------------------------------------------------------------------
// E: Hint becomes error. Fields sit in sections, two to a row. Every field
// always has a line of help under it; when it's wrong, that line turns red
// and says what's wrong instead, and the label goes red, so nothing moves.
// Checked on blur; Save checks the rest and its button says how many are
// left.

const sections: { title: string; fields: Field[] }[] = [
  { title: "Who they are", fields: ["name", "email", "country", "location"] },
  { title: "Their work", fields: ["role", "status", "accountId", "startDate"] },
];

function VariantE(props: Props) {
  const [errors, setErrors] = useErrors(props.invalid);
  const [tried, setTried] = useState(Boolean(props.invalid));
  const form = useRef<HTMLFormElement>(null);
  const control = useControls(props);
  const count = fields.filter((f) => errors[f]).length;

  const recheck = (only?: Field) =>
    setTimeout(() => {
      if (!form.current) return;
      const found = check(read(form.current));
      setErrors((was) => {
        if (!only) return { ...found, email: found.email ?? undefined };
        return { ...was, [only]: found[only] };
      });
    });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const found = check(read(event.currentTarget));
    setErrors(found);
    setTried(true);
    const first = firstOf(found);
    if (first) {
      event.preventDefault();
      focus(first);
    }
  };

  return (
    <Form
      ref={form}
      method="post"
      noValidate
      onSubmit={onSubmit}
      onBlur={(e) => {
        const f = fieldOf(e);
        if (f) recheck(f);
      }}
      onChange={() => tried && recheck()}
      onKeyUp={() => tried && recheck()}
      className="flex max-w-2xl flex-col gap-6"
    >
      <h2 className="text-xl font-semibold">{props.title}</h2>
      {sections.map((section) => (
        <fieldset key={section.title} className="rounded-lg border p-4">
          <legend className="px-1 text-sm font-medium text-muted-foreground">
            {section.title}
          </legend>
          <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
            {section.fields.map((f) => (
              <div key={f} className="flex flex-col gap-1.5">
                <Label
                  htmlFor={idOf(f)}
                  className={cn(errors[f] && "text-destructive")}
                >
                  {labels[f]}
                </Label>
                {control(
                  f,
                  errors[f]
                    ? { "aria-invalid": true, "aria-describedby": `${f}-help` }
                    : { "aria-describedby": `${f}-help` },
                  // A thin red border, without the shared wide red halo.
                  // Focus still gets its usual ring.
                  "aria-invalid:ring-0 aria-invalid:focus-visible:ring-3 aria-invalid:focus-visible:ring-destructive/20 dark:aria-invalid:border-destructive",
                )}
                <p
                  id={`${f}-help`}
                  className={cn(
                    "min-h-4 text-xs",
                    errors[f]
                      ? "font-medium text-destructive"
                      : "text-muted-foreground",
                  )}
                >
                  {errors[f] ?? hints[f] ?? " "}
                </p>
              </div>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="flex items-center gap-3">
        <Actions
          cancelTo={props.cancelTo}
          label={tried && count ? `Save (${count} to fix)` : "Save"}
        />
      </div>
    </Form>
  );
}
