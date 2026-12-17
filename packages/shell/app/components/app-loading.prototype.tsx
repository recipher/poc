/* eslint-disable react-refresh/only-export-components -- PROTOTYPE, throwaway */
/**
 * PROTOTYPE, throwaway. The question: what should "Loading <App>…" look like,
 * to belong with the App-level error and not-found pages (`StatusPage`)?
 *
 * Four variants plus today's, switchable via `?variant=`, in the Shell's real
 * chrome: `npm run prototype:app-loading`. They use the status page's own
 * stylesheet, so the heading lands exactly where an error page's would.
 */
import { findApp } from "@poc/chrome/apps";
import { statusPageStyles } from "@poc/chrome/status-page";
import { Skeleton } from "@poc/ui/components/skeleton";
import { Spinner } from "@poc/ui/components/spinner";

export interface LoadingProps {
  slug: string;
  label: string;
}

/** What `status-page.ts` would gain: a neutral pill whose dot pulses. */
const loadingStyles = `
.status-page .pill.loading .dot{animation:status-page-pulse 1.2s infinite}
.status-page .track.sweeping{position:relative}
.status-page .track.sweeping .fill{position:absolute;width:35%;background:var(--muted-foreground);animation:loading-sweep 1.4s ease-in-out infinite}
@keyframes loading-sweep{from{left:-35%}to{left:100%}}
@media (prefers-reduced-motion:reduce){.status-page .pill.loading .dot{animation:none}.status-page .track.sweeping .fill{animation:none;left:0;width:100%;opacity:.4}}
`;

function Styles() {
  return <style>{statusPageStyles + loadingStyles}</style>;
}

function LoadingPill() {
  return (
    <span className="pill neutral loading">
      <span className="dot" />
      Loading
    </span>
  );
}

const fadeIn = "animate-in duration-300 fade-in";

/** Today's: a spinner and a line of small muted text, top left. */
export function Today({ label }: LoadingProps) {
  return (
    <div
      role="status"
      className={`absolute top-0 left-0 flex items-center gap-2 p-4 text-sm text-muted-foreground ${fadeIn}`}
    >
      <Spinner />
      Loading {label}…
    </div>
  );
}

/** A: the status page itself. "Loading" is one more state its pill can say. */
export function VariantA({ label }: LoadingProps) {
  return (
    <div
      role="status"
      aria-label={`Loading ${label}…`}
      className={`status-page framed absolute inset-x-0 top-0 ${fadeIn}`}
    >
      <Styles />
      <div className="column">
        <h1>
          <span>{label}</span>
          <LoadingPill />
        </h1>
        <p className="sentence">Getting {label} ready. This won’t take long.</p>
      </div>
    </div>
  );
}

/** B: no pill; the Maintenance page's progress track, sweeping, says it. */
export function VariantB({ label }: LoadingProps) {
  return (
    <div
      role="status"
      aria-label={`Loading ${label}…`}
      className={`status-page framed absolute inset-x-0 top-0 ${fadeIn}`}
    >
      <Styles />
      <div className="column">
        <h1>
          <span>{label}</span>
        </h1>
        <div className="track sweeping">
          <div className="fill" />
        </div>
        <div className="ends">
          <span>Loading…</span>
        </div>
      </div>
    </div>
  );
}

/** C: the heading and pill over the page taking shape, at its full width. */
export function VariantC({ label }: LoadingProps) {
  return (
    <div
      role="status"
      aria-label={`Loading ${label}…`}
      className={`status-page framed absolute inset-x-0 top-0 ${fadeIn}`}
    >
      <Styles />
      <div className="column" style={{ maxWidth: "none" }}>
        <h1>
          <span>{label}</span>
          <LoadingPill />
        </h1>
        <div aria-hidden className="flex flex-col gap-6">
          <Skeleton className="h-9 w-full max-w-sm" />
          <div className="flex flex-col gap-5">
            {["w-48", "w-64", "w-40", "w-56", "w-44", "w-60"].map((width) => (
              <div key={width} className="flex items-center gap-4">
                <Skeleton className="size-9 shrink-0 rounded-full" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className={`h-4 ${width}`} />
                  <Skeleton className="h-3 w-32" />
                </div>
                <Skeleton className="hidden h-4 w-24 sm:block" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** D: centred in the content area, led by the App's icon: a splash. */
export function VariantD({ slug, label }: LoadingProps) {
  const Icon = findApp(slug)?.icon;
  return (
    <div
      role="status"
      aria-label={`Loading ${label}…`}
      className={`status-page absolute inset-0 flex flex-col items-center justify-center gap-4 pb-24 ${fadeIn}`}
    >
      <Styles />
      {Icon && (
        <span className="flex size-16 items-center justify-center rounded-2xl bg-muted text-foreground">
          <Icon className="size-8" />
        </span>
      )}
      <h1 style={{ margin: 0 }}>{label}</h1>
      <LoadingPill />
    </div>
  );
}

export const variants = [
  { key: "A", name: "Status page", Component: VariantA },
  { key: "B", name: "Progress track", Component: VariantB },
  { key: "C", name: "Page taking shape", Component: VariantC },
  { key: "D", name: "Centred splash", Component: VariantD },
  { key: "today", name: "Today’s", Component: Today },
] as const;
