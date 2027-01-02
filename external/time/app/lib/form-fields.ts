/**
 * Calls `changed` whenever a field in `form` may have, until what it gives is
 * called. Fields that keep what's typed to themselves render nothing where
 * the form is: typing and ticking are heard as events, and a choice, which
 * sets a hidden field or shows others, as a change to the form. So is a shared
 * checkbox or radio, a button that keeps its tick in an attribute. The events
 * are heard at the window, after React: heard at the form, before it, setting
 * state renders a controlled field's old value over what was typed.
 */
export function onFieldsChange(form: HTMLFormElement, changed: () => void) {
  const changes = new MutationObserver(changed);
  changes.observe(form, {
    subtree: true,
    childList: true,
    attributeFilter: ["value", "aria-checked"],
  });
  const heard = ({ target }: Event) => {
    if (target instanceof Node && form.contains(target)) changed();
  };
  window.addEventListener("input", heard);
  window.addEventListener("change", heard);
  return () => {
    changes.disconnect();
    window.removeEventListener("input", heard);
    window.removeEventListener("change", heard);
  };
}

/** What `form` would send, as text. */
export const fieldsOf = (form: HTMLFormElement): Record<string, string> =>
  Object.fromEntries(
    [...new FormData(form)].filter(
      (field): field is [string, string] => typeof field[1] === "string",
    ),
  );
