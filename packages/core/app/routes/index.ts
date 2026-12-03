import { redirect } from "react-router";

/** Core has no page of its own: it opens on the Home app. */
export function loader() {
  return redirect("/home");
}
