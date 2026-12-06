/**
 * What Access's `/api/users*` answer, and its pages read: Users as Access
 * shows them, in the browser's terms rather than the Management API's.
 */

/** A User, everything Access shows of one. Dates are ISO strings. */
export interface UserDetails {
  /** Auth0's user id, such as `auth0|…`. */
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  blocked: boolean;
  created: string | null;
  /** Null if they've never signed in. */
  lastSignIn: string | null;
  signInCount: number;
}

/** What to call a User: their name, or else their email, or else their id. */
export function displayName(user: UserDetails) {
  return user.name || user.email || user.id;
}

/** A page of a search: `GET /api/users?q=&page=`. */
export interface UserPage {
  users: UserDetails[];
  /** One-based, as in the address. */
  page: number;
  /** How many pages the search can show; at least one. */
  pages: number;
}

/** Someone to invite: `POST /api/users`'s body. */
export interface InviteRequest {
  email: string;
  name: string;
}

/** What `POST /api/users` answers: the new User, and the link to send them. */
export interface Invitation {
  user: UserDetails;
  /** A password-change ticket's link, for the new User to set a password. */
  link: string;
}

/** `PATCH /api/users/<id>`'s body: block the User, or unblock them. */
export interface BlockRequest {
  blocked: boolean;
}

/**
 * Why an Administrator can't block themselves: the API's 409, and what
 * their own page says beside its disabled control.
 */
export const selfBlockRefusal = "You can't block yourself.";

/** A refusal from Access's API: `{ error }`, with its status. */
export interface ApiErrorBody {
  error: string;
}

/** Where the list is: a search (`""` for everyone) and a one-based page. */
export interface ListSearch {
  q: string;
  page: number;
}

/**
 * The list's search and page as an address's query: `?q=…&page=…`, leaving
 * out an empty search and the first page, so everyone's first page is `""`.
 */
export function searchFor({ q, page }: ListSearch) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  return search ? `?${search}` : "";
}

/** A one-based page number from the address; 1 for anything else. */
export function pageOf(value: string | null) {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/** The list's address, `/`, with its query (`?…`, or `""`). */
export function listHref(search: string) {
  return `/${search}`;
}

/**
 * A User's address, `/users/<id>`, the id encoded, `|` included, with the
 * list's query (`?…`, or `""`) beside them.
 */
export function userHref(id: string, search: string) {
  return `/users/${encodeURIComponent(id)}${search}`;
}
