// The address of one person's Downloads. It names them by their Auth0 id,
// never by the email searched for: the Shell gives a page's address to the
// Assistant and to Trails (ADR 0117).
import { isDate } from "@poc/ui/lib/date";

import { askedPageOf } from "./list-page.ts";

/** Whose Downloads, from and to which UK days, and which page of them. */
export interface PersonDownloadsAsked {
  person?: string;
  from?: string;
  to?: string;
  page?: number;
}

/** A real date, from the year 1, which is where Postgres's begin. */
const dayOf = (value: string | null) =>
  value && isDate(value) && value >= "0001" ? value : undefined;

/** What the page's search asks for. */
export const askedOf = (search: URLSearchParams) => ({
  person: search.get("person") || undefined,
  from: dayOf(search.get("from")),
  to: dayOf(search.get("to")),
  page: askedPageOf(search),
});

/** The page's address, asking for `asked`. */
export function personDownloadsHref({
  person,
  from,
  to,
  page = 1,
}: PersonDownloadsAsked) {
  const search = new URLSearchParams();
  if (person) search.set("person", person);
  if (from) search.set("from", from);
  if (to) search.set("to", to);
  if (page > 1) search.set("page", String(page));
  return `/downloads${search.size > 0 ? `?${search}` : ""}`;
}
