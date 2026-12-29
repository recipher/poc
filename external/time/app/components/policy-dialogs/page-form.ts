import {
  createContext,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useRef,
} from "react";

/** A setting's form as the page it shows in sees it, whose buttons send it. */
export interface ShownForm {
  /** Whether it's being checked. */
  busy: boolean;
  /** Whether sending it goes on to list a Type's Cases, before it's checked. */
  listsNext: boolean;
  /**
   * For a Type's settings, whether they'd have Steps as they are now, counted
   * per Leave year; nothing where the form doesn't say.
   */
  hasSteps: boolean | undefined;
  /** Whether what was last sent was refused. */
  refused: boolean;
  /** Whether anything in it has changed since it opened. */
  isTyped: () => boolean;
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

/** Whether the setting forms show in a page, not in dialogs. */
export const useInPage = () => useContext(PageFormContext) !== undefined;

/** `classes`, which make a part of a dialog scroll, or none in a page, which scrolls as a whole. */
export const useDialogScroll = (classes: string) =>
  useInPage() ? undefined : classes;

/** Where a form says a field, or the whole of it, is wrong. */
const refusals = "[aria-invalid=true], [data-refusal]";

/**
 * Tells the page a setting's form shows in, if it does, how it is, and
 * scrolls to what's wrong each time it's refused. Gives the ref its `<form>`
 * takes, and whether anything in it has changed since it opened.
 */
export function usePageForm({
  saving,
  invalid,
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
    () => latest.current.typedBefore || now() !== opened.current,
    [now],
  );
  useEffect(() => {
    opened.current ??= now();
  }, [now]);

  const refused = invalid !== undefined;
  const goesBack = onBack !== undefined;
  useEffect(() => {
    if (!show || !shown) return;
    show({
      busy: saving,
      listsNext,
      hasSteps,
      refused,
      isTyped,
      send: () => form.current?.requestSubmit(),
      back: goesBack ? () => latest.current.onBack?.(isTyped()) : undefined,
    });
    return () => show(undefined);
  }, [show, shown, saving, listsNext, hasSteps, refused, goesBack, isTyped]);

  // What's wrong may be off the screen, in a form taller than it.
  useEffect(() => {
    if (show && invalid) {
      form.current?.querySelector(refusals)?.scrollIntoView({
        block: "center",
      });
    }
  }, [show, invalid]);
  return { form, isTyped };
}
