import { useState, type FocusEvent, type FormEvent } from "react";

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

function valuesOf(form: HTMLFormElement) {
  const values: Record<string, string> = {};
  for (const [key, value] of new FormData(form)) {
    values[key] = key in values ? `${values[key]},${value}` : String(value);
  }
  return values;
}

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

  // Don't validate when focus moves into a popover list the field aria-controls.
  const onBlur = (event: FocusEvent<HTMLFormElement>) => {
    const field = fieldOf(event.target, fields);
    if (!field || opens(event.target, event.relatedTarget)) return;
    const found = wrongIn(event.currentTarget);
    setErrors((was) => ({ ...was, [field]: found[field] }));
  };

  const onChange = (event: FormEvent<HTMLFormElement>) => {
    if (tried) setErrors(wrongIn(event.currentTarget));
  };

  // DatePicker signals changes via an `input` event from its hidden input.
  const onInput = (event: FormEvent<HTMLFormElement>) => {
    if ((event.target as HTMLInputElement).type === "hidden") onChange(event);
  };

  // Select and Combobox update their value on render after click/key without firing change.
  const recheckSoon = (event: FormEvent<HTMLFormElement>) => {
    if (!tried) return;
    const form = event.currentTarget;
    setTimeout(() => setErrors(wrongIn(form)));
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
