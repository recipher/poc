import { data } from "react-router";

/**
 * Matches any path no other route does. Without it React Router would skip the
 * root middleware and loader for those paths, so a top-level hit wouldn't get
 * the bridge and a framed one wouldn't get its `frame-ancestors` header.
 */
export function loader() {
  throw data(null, { status: 404 });
}

/**
 * Never renders, as the loader always throws to the root error boundary; but
 * without a component this would be a resource route, answering with raw data.
 */
export default function NotFound() {
  return null;
}
