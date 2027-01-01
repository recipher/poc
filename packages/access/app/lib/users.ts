import { searchOf } from "@poc/ui/lib/search-string";

/** Dates are ISO strings. */
export interface UserDetails {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  blocked: boolean;
  created: string | null;
  lastSignIn: string | null;
  signInCount: number;
}

export function displayName(user: UserDetails) {
  return user.name || user.email || user.id;
}

export interface ListedUser extends UserDetails {
  administrator: boolean;
}

export interface UserPage {
  users: ListedUser[];
  /**
   * Administrators' emails on this page with no Auth0 User (held only in FGA).
   * Empty outside the Administrators view.
   */
  emails: string[];
  canManageAdministrators?: boolean;
  /** One-based. */
  page: number;
  /** At least one. */
  pages: number;
  /** How many match, on every page together. */
  total: number;
  /** The list it answers, where that isn't the one now asked for. */
  answers?: Required<ListSearch>;
}

export interface InviteRequest {
  email: string;
  name: string;
}

export interface Invitation {
  user: UserDetails;
  link: string;
}

export interface BlockRequest {
  blocked: boolean;
}

export interface BlockAnswer extends UserDetails {
  /** Set when blocking failed to end all Connections. */
  connectionsLeft?: true;
}

export interface ConnectionsAnswer {
  remaining: boolean;
}

export const selfBlockRefusal = "You can’t block yourself.";

/** Records are ids, unnamed: Access has no Copies of them (ADR 0017). */
export interface Permissions {
  administrator: boolean;
  canManageAdministrators: boolean;
  owns: { workers: string[]; accounts: string[] };
  /** Operations team ids (ADR 0109). */
  operationsTeams: string[];
}

export interface AdministratorRequest {
  administrator: boolean;
}

export const selfAdministratorRefusal =
  "You can’t remove yourself as an Administrator. Ask another Administrator to.";

export interface ApiErrorBody {
  error: string;
}

export interface ListSearch {
  administrators?: boolean;
  q: string;
  page: number;
  size: number;
}

export function searchFor(list: ListSearch) {
  return searchOf(listParams(list));
}

export function listParams({ administrators, q, page, size }: ListSearch) {
  const params = new URLSearchParams();
  if (administrators) params.set("administrators", "1");
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  if (size !== pageSize) params.set("size", String(size));
  return params;
}

export function administratorsOf(value: string | null) {
  return value === "1";
}

export function pageOf(value: string | null) {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

export const pageSize = 10;

/** Auth0 Management API limit. */
export const maxPageSize = 100;

export function sizeOf(value: string | null) {
  const size = Number(value);
  return Number.isInteger(size) && size >= 1
    ? Math.min(size, maxPageSize)
    : pageSize;
}

export function listHref(search: string) {
  return `/${search}`;
}

export function userHref(id: string, search: string) {
  return `/users/${encodeURIComponent(id)}${search}`;
}

export function signInsHref(id: string, search: string) {
  return `/users/${encodeURIComponent(id)}/sign-ins${search}`;
}
