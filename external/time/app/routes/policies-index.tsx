import { redirect } from "react-router";

/** Policies opens at the Default Policy. */
export function loader() {
  return redirect("/policies/default");
}

/**
 * Never drawn, as the loader always redirects, but it makes `/policies` a
 * page, not a resource route, so a refusal shows the root's error boundary.
 */
export default function PoliciesIndex() {
  return null;
}
