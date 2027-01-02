import {
  createContext,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import { focusIsNowhere } from "@poc/ui/lib/focus";

import { onFieldsChange } from "../../lib/form-fields";

/** A setting's form as the page it shows in sees it, whose buttons send it. */
export interface ShownForm {
  busy: boolean;
  /** Whether sending it goes on to list a Type's Cases, before it's checked. */
  listsNext: boolean;
  /**
   * For a Type's settings, whether they'd have Steps as they are now, counted
   * per Leave year; nothing where the form doesn't say.
   */
  hasSteps: boolean | undefined;
  refused: boolean;
  /** Whether anything in it has changed since it opened, asked as it's sent. */
  isTyped: () => boolean;
  /** The same, kept as it changes, for what has to know as it does. */
  typed: boolean;
  /** Sends it, to be checked, or to list the Cases. */
  send: () => void;
  /** From a Type's Cases, goes back to its settings, keeping both. */
  back: (() => void) | undefined;
}

/**
 * For the Policy page's setting forms where they show in a page of their own
 * rather than a dialog, as in setting a Policy up: takes the form showing, or
 * nothing once it goes. None outside a provider, where they show in dialogs.
 */
export const PageFormContext = createContext<
  ((form: ShownForm | undefined) => void) | undefined
>(undefined);

export const useInPage = () => useContext(PageFormContext) !== undefined;

/**
 * `classes`, which make a part of a dialog scroll, or none in a page, which
 * scrolls as a whole. `relative` keeps the hidden inputs of its selects and
 * checkboxes inside it: they'd stretch the dialog past its buttons otherwise.
 */
export const useDialogScroll = (classes: string) =>
  useInPage() ? undefined : `relative ${classes}`;

const refusals = "[aria-invalid=true], [data-refusal]";

/**
 * Tells the page a setting's form shows in, if it does, how it is, and
 * scrolls to what's wrong each time it's refused. Gives the ref its `<form>`
 * takes, and whether anything in it has changed since it opened.
 */
export function usePageForm({
  saving,
  invalid,
  toFix = 0,
  listsNext = false,
  hasSteps,
  shown = true,
  sends,
  typedBefore = false,
  onBack,
}: {
  saving: boolean;
  /** What the action answered, if it refused it. */
  invalid: object | undefined;
  /** How many fields its own checks refuse, once it has been sent. */
  toFix?: number;
  listsNext?: boolean;
  hasSteps?: boolean;
  /** Whether it's the one showing: a Type's is kept, hidden, while its Cases are listed. */
  shown?: boolean;
  /** What it sends, where that's more than its fields say. */
  sends?: Record<string, unknown>;
  /** Whether something sent with it was changed before it opened. */
  typedBefore?: boolean;
  /** Goes back to the Type's settings, told whether anything here has changed. */
  onBack?: ((typed: boolean) => void) | undefined;
}): { form: RefObject<HTMLFormElement | null>; isTyped: () => boolean } {
  const show = useContext(PageFormContext);
  const form = useRef<HTMLFormElement>(null);
  const latest = useRef({ sends, typedBefore, onBack });
  const opened = useRef<string>(undefined);
  useEffect(() => {
    latest.current = { sends, typedBefore, onBack };
  });

  const now = useCallback(
    () =>
      JSON.stringify(
        latest.current.sends ?? [...new FormData(form.current ?? undefined)],
      ),
    [],
  );
  const isTyped = useCallback(
    () =>
      latest.current.typedBefore ||
      (opened.current !== undefined && now() !== opened.current),
    [now],
  );
  // A shared checkbox or radio has its hidden input only from its second
  // render, so what the form opened with is what it sends after that.
  const [drawn, setDrawn] = useState(false);
  useEffect(() => setDrawn(true), []);
  useEffect(() => {
    if (drawn) opened.current ??= now();
  }, [drawn, now]);

  const [typed, setTyped] = useState(false);
  const watched = show !== undefined && shown;
  useEffect(() => {
    const fields = form.current;
    if (!watched || !fields) return;
    return onFieldsChange(fields, () => setTyped(isTyped()));
  }, [watched, isTyped]);
  // What it `sends`, and whether it was typed in before, come by rendering.
  useEffect(() => {
    if (watched) setTyped(isTyped());
  });

  // How many times the page has sent it.
  const [times, setTimes] = useState(0);
  const refused = invalid !== undefined || toFix > 0;
  const goesBack = onBack !== undefined;
  useEffect(() => {
    if (!show || !shown) return;
    show({
      busy: saving,
      listsNext,
      hasSteps,
      refused,
      isTyped,
      typed,
      send: () => {
        form.current?.requestSubmit();
        setTimes((times) => times + 1);
      },
      back: goesBack ? () => latest.current.onBack?.(isTyped()) : undefined,
    });
    return () => show(undefined);
  }, [
    show,
    shown,
    saving,
    listsNext,
    hasSteps,
    refused,
    goesBack,
    isTyped,
    typed,
  ]);

  // What's wrong may be off the screen, in a form taller than it.
  useEffect(() => {
    if (show && (invalid || times > 0)) {
      const wrong = form.current?.querySelector<HTMLElement>(refusals);
      wrong?.scrollIntoView({ block: "center" });
      // Its own checks go to the field: what the action refuses comes later,
      // once the button that sent it has been disabled.
      if (focusIsNowhere()) wrong?.focus({ preventScroll: true });
    }
  }, [show, invalid, times]);
  // A dialog's checks go to the first field that's wrong, whose message may
  // still be under the edge of what scrolls, or the buttons over it on a phone.
  const anyToFix = toFix > 0;
  useEffect(() => {
    const field = document.activeElement;
    if (!show && anyToFix && field && form.current?.contains(field)) {
      field.closest("[data-field]")?.scrollIntoView({ block: "center" });
    }
  }, [show, anyToFix]);
  return { form, isTyped };
}
