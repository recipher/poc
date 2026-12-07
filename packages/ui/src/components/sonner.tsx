import {
  ArrowPathIcon,
  BellAlertIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  XCircleIcon,
  XMarkIcon,
} from "@heroicons/react/16/solid";
import { Toaster as Sonner, toast, type ToasterProps } from "sonner";

/**
 * The live region each mounted Toaster shows its toasts in. Sonner renders
 * it polite whatever it holds, so the helpers below set how the next toast
 * is announced before it's drawn: politely for a success, assertively for
 * an error. Sonner draws a toast on the next tick, after the change, and
 * React leaves the attribute be, as Sonner always renders the same value.
 */
const regions = new Set<HTMLElement>();

function announce(politeness: "polite" | "assertive") {
  for (const region of regions) region.setAttribute("aria-live", politeness);
}

function register(region: HTMLElement | null) {
  if (!region) return;
  regions.add(region);
  return () => {
    regions.delete(region);
  };
}

/**
 * Where toasts show: one per page, in the bottom-right corner, with a green
 * icon on a success, a red one on an error, and a mustard bell on a notice.
 * A success or an error
 * replaces whatever's showing; notices stack, up to three in sight. `theme`
 * is the theme the page shows (`light` or `dark`), passed in
 * so this package needs no framework to know it.
 */
function Toaster({
  theme,
  ...props
}: Omit<ToasterProps, "theme"> & { theme: "light" | "dark" }) {
  return (
    <Sonner
      ref={register}
      theme={theme}
      position="bottom-right"
      visibleToasts={3}
      className="toaster group"
      icons={{
        success: (
          <CheckCircleIcon
            aria-hidden
            className="size-4 text-green-600 dark:text-green-500"
          />
        ),
        info: <InformationCircleIcon aria-hidden className="size-4" />,
        warning: <ExclamationTriangleIcon aria-hidden className="size-4" />,
        error: <XCircleIcon aria-hidden className="size-4 text-destructive" />,
        loading: <ArrowPathIcon aria-hidden className="size-4 animate-spin" />,
        close: <XMarkIcon aria-hidden className="size-4" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast",
        },
      }}
      {...props}
    />
  );
}

/** How long a success toast shows before it goes by itself. */
const successDuration = 4000;

/**
 * Confirms a save, naming the record ("Saved Ada Lovelace"). It's announced
 * politely and goes by itself after about 4 seconds, replacing any toast
 * showing.
 */
function toastSuccess(message: string) {
  dismissToasts();
  announce("polite");
  toast.success(<span role="status">{message}</span>, {
    duration: successDuration,
  });
}

/**
 * Reports a save that failed unexpectedly, naming the record ("Couldn't save
 * Ada Lovelace: …"). It's announced assertively and stays until dismissed,
 * replacing any toast showing.
 */
function toastError(message: string) {
  dismissToasts();
  announce("assertive");
  toast.error(<span role="alert">{message}</span>, {
    duration: Infinity,
    closeButton: true,
  });
}

/** How long a notice shows before it goes by itself. */
const noticeDuration = 8000;

/**
 * Tells of something that happened elsewhere, such as a new Notification,
 * in `content` (which may hold a link), beside a mustard bell. It's
 * announced politely and goes by itself after about 8 seconds, so it has no
 * close button, as a success has none. It stacks with the toasts already
 * showing, each going in its own time.
 */
function toastNotice(content: React.ReactNode) {
  announce("polite");
  toast(<div role="status">{content}</div>, {
    duration: noticeDuration,
    icon: (
      <BellAlertIcon
        aria-hidden
        className="size-4 text-yellow-600 dark:text-yellow-500"
      />
    ),
  });
}

/**
 * Dismisses every toast. Toasts outlive the Toaster that showed them, and a
 * new Toaster shows those still open, so tests clear them between each.
 */
function dismissToasts() {
  toast.dismiss();
}

export { dismissToasts, Toaster, toastError, toastNotice, toastSuccess };
