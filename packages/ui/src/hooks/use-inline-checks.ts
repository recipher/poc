import { useState, type FocusEvent, type FormEvent } from "react";

/** Each wrong field's error, by field. */
export type FieldErrors<F extends string> = Partial<Record<F, string>>;

type InlineChecksOptions<F extends string> = {
  /** The form's fields, in order. */
  fields: readonly F[];
  /** The form's errors for what it holds, by field: the browser's copy of the server's rules. */
  check: (values: Record<string, string>) => FieldErrors<F>;
  /** Prefixes each control's id, e.g. "worker" for "worker-name". */
  idPrefix: string;
  /**
   * The server's answer to the last Save, if it refused it: its errors,
   * which show as the browser's do, and what was submitted, by field, as
   * `check` gets it: a field submitted more than once with its values
   * joined with commas.
   */
  server?: { errors: FieldErrors<F>; values: Record<string, string> };
};

/** The form field a `FormField` holds the element in, if any. */
function fieldOf<F extends string>(element: Element, fields: readonly F[]) {
  const name = element.closest("[data-field]")?.getAttribute("data-field");
  return fields.find((field) => field === name);
}

/** Whether `to` is in the list `from` opens, which it `aria-controls`. */
function opens(from: Element, to: Element | null) {
  const list = from.getAttribute("aria-controls");
  return Boolean(to && list && document.getElementById(list)?.contains(to));
}

/**
 * What the form holds, by field. A field it submits more than once, such as
 * a `MultiCombobox`'s, holds its values joined with commas.
 */
function valuesOf(form: HTMLFormElement) {
  const values: Record<string, string> = {};
  for (const [key, value] of new FormData(form)) {
    values[key] = key in values ? `${values[key]},${value}` : String(value);
  }
  return values;
}

/**
 * When a form's fields show their errors: each one once the User leaves it,
 * and all of them on Save, which sends nothing while one is wrong but goes
 * to the first. After a Save, every field is rechecked as the User types or
 * chooses. Spread `form` on the form, and give each `FormField`
 * `field(name)`.
 */
export function useInlineChecks<F extends string>({
  fields,
  check,
  idPrefix,
  server,
}: InlineChecksOptions<F>) {
  const [errors, setErrors] = useState<FieldErrors<F>>(server?.errors ?? {});
  /** Whether the User has tried to Save. */
  const [tried, setTried] = useState(Boolean(server));
  // A new answer from the server replaces what shows.
  const [serverAnswer, setServerAnswer] = useState(server);
  if (serverAnswer !== server) {
    setServerAnswer(server);
    setErrors(server?.errors ?? {});
    if (server) setTried(true);
  }
  const idOf = (field: F) => `${idPrefix}-${field}`;

  /**
   * What's wrong with the form as it is: the browser's errors, and the
   * server's for a field still as it was sent (a taken email), which only
   * the server can say.
   */
  const wrongIn = (form: HTMLFormElement) => {
    const values = valuesOf(form);
    const found = check(values);
    for (const field of fields) {
      const said = serverAnswer?.errors[field];
      if (said && values[field] === serverAnswer.values[field])
        found[field] ??= said;
    }
    return found;
  };

  /**
   * Checks the field the User leaves, but not for the list it opens (a
   * Select's or Combobox's, which it `aria-controls`).
   */
  const onBlur = (event: FocusEvent<HTMLFormElement>) => {
    const field = fieldOf(event.target, fields);
    if (!field || opens(event.target, event.relatedTarget)) return;
    const found = wrongIn(event.currentTarget);
    setErrors((was) => ({ ...was, [field]: found[field] }));
  };

  /** Checks every field as the User types, once they've tried to Save. */
  const onChange = (event: FormEvent<HTMLFormElement>) => {
    if (tried) setErrors(wrongIn(event.currentTarget));
  };

  /**
   * Checks every field once a `DatePicker` has a new date, which it says
   * with an `input` event from its hidden input. A typed field's `input`
   * is its change, already checked.
   */
  const onInput = (event: FormEvent<HTMLFormElement>) => {
    if ((event.target as HTMLInputElement).type === "hidden") onChange(event);
  };

  /**
   * Checks every field after any click or key, once the User has tried to
   * Save, for a choice: a Select or Combobox sets its value as it renders,
   * after the click or key that chose it, and fires no change.
   */
  const recheckSoon = (event: FormEvent<HTMLFormElement>) => {
    if (!tried) return;
    const form = event.currentTarget;
    setTimeout(() => setErrors(wrongIn(form)));
  };

  /** Checks every field, and sends nothing if one is wrong but goes to it. */
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const found = check(valuesOf(event.currentTarget));
    setErrors(found);
    setTried(true);
    const first = fields.find((field) => found[field]);
    if (!first) return;
    event.preventDefault();
    document.getElementById(idOf(first))?.focus();
  };

  return {
    /** How many fields are wrong, once the User has tried to Save. */
    toFix: tried ? fields.filter((field) => errors[field]).length : 0,
    form: {
      noValidate: true,
      onBlur,
      onChange,
      onInput,
      onClick: recheckSoon,
      onKeyUp: recheckSoon,
      onSubmit,
    },
    field: (name: F) => ({ name, id: idOf(name), error: errors[name] }),
  };
}
