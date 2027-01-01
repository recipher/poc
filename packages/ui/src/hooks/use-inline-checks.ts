import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type FormEvent,
} from "react";

export type FieldErrors<F extends string> = Partial<Record<F, string>>;

type InlineChecksOptions<F extends string> = {
  fields: readonly F[];
  check: (values: Record<string, string>) => FieldErrors<F>;
  idPrefix: string;
  server?: { errors: FieldErrors<F>; values: Record<string, string> };
};

function fieldOf<F extends string>(element: Element, fields: readonly F[]) {
  const name = element.closest("[data-field]")?.getAttribute("data-field");
  return fields.find((field) => field === name);
}

function opens(from: Element, to: Element | null) {
  const list = from.getAttribute("aria-controls");
  return Boolean(to && list && document.getElementById(list)?.contains(to));
}

/** `shown` without what's now right, and nothing it didn't hold. */
function stillWrong<F extends string>(
  shown: FieldErrors<F>,
  found: FieldErrors<F>,
) {
  const fields = (Object.keys(shown) as F[]).filter((field) => shown[field]);
  return Object.fromEntries(
    fields.map((field) => [field, found[field]]),
  ) as FieldErrors<F>;
}

function valuesOf(form: HTMLFormElement) {
  const values: Record<string, string> = {};
  for (const [key, value] of new FormData(form)) {
    values[key] = key in values ? `${values[key]},${value}` : String(value);
  }
  return values;
}

/**
 * Decides when each `FormField` of a form shows its error: a field's when the User
 * leaves it, and every one on submit, when focus goes to the first. Spread `form`
 * onto the `<form>` and `field(name)` onto each `FormField`. An error goes once any
 * field's change puts it right. `toFix` counts the errors on show, once they've
 * tried to submit.
 *
 * - `check` is the browser's copy of the server's checks, which stay the
 *   authority. Share the messages between them, and test that the two agree
 *   (Worker's `app/lib/worker-checks.ts`).
 * - `server` is what the server refused: its `errors`, and the `values` it
 *   refused. Each shows until its value changes.
 * - A field submitted more than once, as a `MultiCombobox`'s is, reaches `check`
 *   as its values joined with commas. Join the server's the same way.
 * - A field of several inputs is checked once the User leaves the last of them:
 *   give `FormField` `group`, and the first input the control's id.
 * - A hidden input drawn from what's typed, such as a list as JSON, is checked
 *   once it's drawn.
 * - Keep `required` on the controls, for assistive tech: `form` sets
 *   `noValidate`, so the browser's own bubbles never show.
 * - `idPrefix` starts each control's id, as in `worker-name`. When the details are
 *   someone else's, not the User's, browsers must not offer to fill them in, and
 *   some ignore `autoComplete="off"` on an id such as `name`. So keep the prefix,
 *   and give text inputs a token browsers don't know, such as `off-worker-name`.
 */
export function useInlineChecks<F extends string>({
  fields,
  check,
  idPrefix,
  server,
}: InlineChecksOptions<F>) {
  const [errors, setErrors] = useState<FieldErrors<F>>(server?.errors ?? {});
  const [tried, setTried] = useState(Boolean(server));
  // A new answer from the server replaces what shows.
  const [serverAnswer, setServerAnswer] = useState(server);
  if (serverAnswer !== server) {
    setServerAnswer(server);
    setErrors(server?.errors ?? {});
    if (server) setTried(true);
  }
  const idOf = (field: F) => `${idPrefix}-${field}`;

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
  // What's checked once the page has drawn a change is checked as it then is.
  const latest = useRef({ wrongIn, errors });
  useEffect(() => {
    latest.current = { wrongIn, errors };
  });

  // Don't validate when focus moves into a popover list the field aria-controls,
  // or to another input of the same field.
  const onBlur = (event: FocusEvent<HTMLFormElement>) => {
    const field = fieldOf(event.target, fields);
    const to = event.relatedTarget;
    if (!field || opens(event.target, to)) return;
    if (to && fieldOf(to, fields) === field) return;
    const found = wrongIn(event.currentTarget);
    setErrors((was) => ({ ...was, [field]: found[field] }));
  };

  // Select and Combobox update their value on render after click/key without firing
  // change, as does a hidden input drawn from what's typed.
  const recheckSoon = (event: FormEvent<HTMLFormElement>) => {
    const form = event.currentTarget;
    setTimeout(() => {
      const { wrongIn, errors: shown } = latest.current;
      const found = wrongIn(form);
      const next = tried ? found : stillWrong(shown, found);
      // Setting what already shows could land on top of the server's answer to the
      // click that submitted, and lose it.
      if (fields.some((field) => next[field] !== shown[field])) setErrors(next);
    });
  };

  const onChange = (event: FormEvent<HTMLFormElement>) => {
    if (tried) setErrors(wrongIn(event.currentTarget));
    recheckSoon(event);
  };

  // DatePicker signals changes via an `input` event from its hidden input.
  const onInput = (event: FormEvent<HTMLFormElement>) => {
    if ((event.target as HTMLInputElement).type === "hidden") onChange(event);
  };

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
