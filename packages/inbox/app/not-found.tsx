import { StatusPage } from "@poc/chrome/components/status-page";

import { label } from "./app";

/**
 * Any path the Inbox has no page for, as a status page inside the layout, framed
 * or in Isolation, so with no top bar.
 */
export default function NotFound() {
  return <StatusPage error={{ status: 404 }} app={label} home="/" />;
}
