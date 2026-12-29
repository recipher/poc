/**
 * What Access's `/api/users*` answer, and its pages read: Users as Access
 * shows them, in the browser's terms rather than the Management API's.
 */

import { searchOf } from "@poc/ui/lib/search-string";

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

/** A User in the list: with whether they're an Administrator, for the badge. */
export interface ListedUser extends UserDetails {
  administrator: boolean;
}

/**
 * A page of a search: `GET /api/users?administrators=1&q=&page=&size=`. In
 * the Administrators view (`administrators=1`) a page's Users come first,
 * then the emails with no User.
 */
export interface UserPage {
  users: ListedUser[];
  /**
   * The Administrators' emails on this page with no User yet, after the
   * Users: FGA holds them, Auth0 doesn't. Empty but in the Administrators
   * view.
   */
  emails: string[];
  /**
   * In the Administrators view only: whether the signed-in Administrator
   * may remove an email (`can_manage_administrators` on `platform:poc`).
   */
  canManageAdministrators?: boolean;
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

/** What `PATCH /api/users/<id>` answers: the User, blocked or unblocked. */
export interface BlockAnswer extends UserDetails {
  /** Whether a block couldn't end their Connections, so some may be left. */
  connectionsLeft?: true;
}

/** What `GET /api/users/<id>/connections` answers for a Blocked User. */
export interface ConnectionsAnswer {
  /** Whether Auth0 still holds any Connections for them. */
  remaining: boolean;
}

/**
 * Why an Administrator can't block themselves: the API's 409, and what
 * Block's dialog says on their own page.
 */
export const selfBlockRefusal = "You can't block yourself.";

/**
 * What FGA gives a User, as their Permissions tab shows it:
 * `GET /api/users/<id>/permissions`. Records are ids, unnamed: Access has
 * no Copies of them (ADR 0017).
 */
export interface Permissions {
  /** Whether they're an Administrator: `platform:poc#administrator`. */
  administrator: boolean;
  /**
   * Whether the signed-in Administrator may make and remove Administrators
   * (`can_manage_administrators` on `platform:poc`): the switch is enabled
   * only then.
   */
  canManageAdministrators: boolean;
  /** The ids of the Workers and Accounts they own. */
  owns: { workers: string[]; accounts: string[] };
  /** The ids of the Operations teams they're a member of (ADR 0109). */
  operationsTeams: string[];
}

/** `PATCH /api/users/<id>/permissions`'s body: make or remove them. */
export interface AdministratorRequest {
  administrator: boolean;
}

/**
 * Why an Administrator can't make or remove themselves: the API's 409, and
 * what their own Permissions tab says beside the disabled switch.
 */
export const selfAdministratorRefusal =
  "You can't remove yourself as an Administrator. Ask another Administrator to.";

/** A refusal from Access's API: `{ error }`, with its status. */
export interface ApiErrorBody {
  error: string;
}

/**
 * Where the list is: whether it shows only the Administrators (All, unless
 * it says), a search (`""` for everyone), a one-based page, and how many
 * Users to a page.
 */
export interface ListSearch {
  administrators?: boolean;
  q: string;
  page: number;
  size: number;
}

/**
 * The list's filter, search, page and size as an address's query:
 * `?administrators=1&q=…&page=…&size=…`, leaving out All, an empty search,
 * the first page and `pageSize`, so everyone's first page is `""`.
 */
export function searchFor(list: ListSearch) {
  return searchOf(listParams(list));
}

/** The list's search as params, in the order `searchFor` writes them. */
export function listParams({ administrators, q, page, size }: ListSearch) {
  const params = new URLSearchParams();
  if (administrators) params.set("administrators", "1");
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  if (size !== pageSize) params.set("size", String(size));
  return params;
}

/** Whether the address's `administrators` asks for only them: `1`. */
export function administratorsOf(value: string | null) {
  return value === "1";
}

/** A one-based page number from the address; 1 for anything else. */
export function pageOf(value: string | null) {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/** How many Users a page of the list holds, unless `?size=` says otherwise. */
export const pageSize = 10;

/** The most Users a page may hold: the most the Management API gives. */
export const maxPageSize = 100;

/**
 * How many Users a page holds, from the address: `pageSize` for anything
 * but a whole number of 1 or more, and at most `maxPageSize`.
 */
export function sizeOf(value: string | null) {
  const size = Number(value);
  return Number.isInteger(size) && size >= 1
    ? Math.min(size, maxPageSize)
    : pageSize;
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

/**
 * A User's Sign-ins tab, `/users/<id>/sign-ins`, the id encoded, with the
 * list's query (`?…`, or `""`) beside them.
 */
export function signInsHref(id: string, search: string) {
  return `/users/${encodeURIComponent(id)}/sign-ins${search}`;
}
