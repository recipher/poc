import { redirect } from "react-router";

/**
 * Settings' `/` (the Shell's `/settings`) has no page of its own: it opens
 * on My Information.
 */
export function loader() {
  return redirect("/info");
}
