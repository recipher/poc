import { data } from "react-router";

/** A 404, for the nearest column's not-found to show. */
export function notFound(): never {
  throw data(null, { status: 404 });
}
