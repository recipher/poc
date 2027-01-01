/**
 * `control` and everything around it, for `focusNearest` once the control may have
 * gone: take it while it's still on the page.
 */
export function aroundControl(control: HTMLElement | null): HTMLElement[] {
  const around: HTMLElement[] = [];
  for (let at = control; at; at = at.parentElement) around.push(at);
  return around;
}

/**
 * Whether focus is nowhere, or on a control that's been disabled, which in a browser
 * comes to the same. Not when it's in the Shell, around the App: it stays there.
 */
export function focusIsNowhere() {
  const active = document.activeElement;
  return (
    document.hasFocus() &&
    (!active || active === document.body || active.matches(":disabled"))
  );
}

/**
 * Puts focus that's nowhere back on the control, or if that has gone or is
 * disabled, on the nearest thing around it that takes focus (`tabIndex={-1}`), or
 * the page's `<main>`. Focus the User has moved stays where it is, and so does
 * focus in the Shell, around the App. Returns where it put focus, if it did.
 */
export function focusNearest([control, ...around]: readonly HTMLElement[]):
  HTMLElement | undefined {
  if (!control || !focusIsNowhere()) return undefined;
  if (control.isConnected && !control.matches(":disabled")) {
    control.focus();
    return control;
  }
  const place = around.find(
    (each) => each.isConnected && each.matches("[tabindex='-1'], main"),
  );
  if (!place) return undefined;
  if (!place.hasAttribute("tabindex")) {
    place.tabIndex = -1;
    place.style.outline = "none";
  }
  place.focus({ preventScroll: true });
  return place;
}
