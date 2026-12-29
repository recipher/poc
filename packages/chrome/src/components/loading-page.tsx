import {
  statusPageFrame,
  statusPageHeading,
  statusPageStyles,
} from "../status-page";

/** Uses `statusPageFrame` so the heading stays put if the load ends in an error page. */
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
