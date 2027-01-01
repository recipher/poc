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
 * Where toasts show. Each App's root mounts one, with the `theme` the page shows,
 * and everything else calls `toastSuccess`, `toastError` or `toastNotice`.
 *
 * It's an `<ol>`, so once a toast shows, a test's `getByRole("list")` finds two:
 * look in the page's own region. It draws a toast a tick after it's asked.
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
          <CheckCircleIcon aria-hidden className="size-4 text-success-mark" />
        ),
        info: <InformationCircleIcon aria-hidden className="size-4" />,
        warning: <ExclamationTriangleIcon aria-hidden className="size-4" />,
        error: (
          <XCircleIcon aria-hidden className="size-4 text-critical-mark" />
        ),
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

const successDuration = 4000;

/**
 * Says that the User's own save worked. Say it where the outcome is known, as
 * `toastSubmission` from `@poc/ui/react-router` does.
 */
function toastSuccess(message: string) {
  dismissToasts();
  announce("polite");
  toast.success(<span role="status">{message}</span>, {
    duration: successDuration,
  });
}

/**
 * Says that the User's save failed unexpectedly. It stays until it's closed. A
 * mistake they can fix goes beside its field, and a refusal in the form or dialog.
 */
function toastError(message: string) {
  dismissToasts();
  announce("assertive");
  toast.error(<span role="alert">{message}</span>, {
    duration: Infinity,
    closeButton: true,
  });
}

const noticeDuration = 8000;

/**
 * Says that a new Notification has come. Only the Shell calls it.
 */
function toastNotice(content: React.ReactNode) {
  announce("polite");
  toast(<div role="status">{content}</div>, {
    duration: noticeDuration,
    icon: <BellAlertIcon aria-hidden className="size-4 text-unread" />,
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
