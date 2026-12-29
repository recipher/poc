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

const successDuration = 4000;

function toastSuccess(message: string) {
  dismissToasts();
  announce("polite");
  toast.success(<span role="status">{message}</span>, {
    duration: successDuration,
  });
}

function toastError(message: string) {
  dismissToasts();
  announce("assertive");
  toast.error(<span role="alert">{message}</span>, {
    duration: Infinity,
    closeButton: true,
  });
}

const noticeDuration = 8000;

function toastNotice(content: React.ReactNode) {
  announce("polite");
  toast(<div role="status">{content}</div>, {
    duration: noticeDuration,
    icon: (
      <BellAlertIcon
        aria-hidden
        className="size-4 text-amber-600 dark:text-amber-500"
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
