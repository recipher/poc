import {
  statusPageFrame,
  statusPageHeading,
  statusPageStyles,
} from "../status-page";

/**
 * An App still loading, as a status page: `app`'s name (its label) with a
 * "Loading" pill, where the App's own error page would put them, so if the
 * load ends in one the heading stays put. Assistive technology hears only
 * "Loading <App>…". `className` places it.
 */
export function LoadingPage({
  app,
  className,
}: {
  app: string;
  className?: string;
}) {
  const html = `<style>${statusPageStyles}</style>${statusPageFrame({
    heading: statusPageHeading({ name: app, pill: "Loading", tone: "loading" }),
    content: "",
  })}`;
  return (
    <div role="status" className={className}>
      <span className="sr-only">Loading {app}…</span>
      <div
        aria-hidden
        className="status-page framed"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
