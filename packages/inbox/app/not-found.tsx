import { appLabel } from "@poc/chrome/apps";
import { StatusPage } from "@poc/chrome/components/status-page";

import { slug } from "./app";

/**
 * Any path the Inbox has no page for, as a status page inside the layout, framed
 * or in Isolation, so with no top bar.
 */
export default function NotFound() {
  return (
    <>
      <title>Not found</title>
      <StatusPage error={{ status: 404 }} app={appLabel(slug)} />
    </>
  );
}
