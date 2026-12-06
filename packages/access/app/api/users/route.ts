import {
  ManagementError,
  searchLimit,
} from "../../lib/management-client.server";
import {
  type Invitation,
  type InviteRequest,
  pageOf,
  sizeOf,
  type UserPage,
} from "../../lib/users";
import { forAdministrators, refuse } from "../administrators.server";
import { toUserDetails } from "./details";

/**
 * The furthest page of `size` the Management API will give: it refuses a
 * page that runs past a search's first {@link searchLimit} Users.
 */
function furthestPage(size: number) {
  return Math.floor(searchLimit / size);
}

/**
 * `GET /api/users?q=<search>&page=<n>&size=<n>`: a page (one-based) of Users
 * whose name or email matches the search, `size` to a page (10 unless it
 * says). A page past the end gives the last page, at the cost of asking the
 * Management API again, since only its answer says how many pages there are.
 */
export const GET = forAdministrators(async (request, { management }) => {
  const query = new URL(request.url).searchParams;
  const search = query.get("q") ?? "";
  const size = sizeOf(query.get("size"));
  const pageAt = (page: number) =>
    management.searchUsers({ search, page: page - 1, perPage: size });

  let page = Math.min(pageOf(query.get("page")), furthestPage(size));
  let found = await pageAt(page);
  const pages = Math.max(
    1,
    Math.min(Math.ceil(found.total / size), furthestPage(size)),
  );
  if (page > pages) {
    page = pages;
    found = await pageAt(page);
  }
  return Response.json({
    users: found.users.map(toUserDetails),
    page,
    pages,
  } satisfies UserPage);
});

/** Enough of an email address to be worth sending to Auth0. */
const emailPattern = /^[^\s@]+@[^\s@]+$/;

/** `POST /api/users`'s body, trimmed, or undefined if it isn't one. */
async function inviteRequest(
  request: Request,
): Promise<InviteRequest | undefined> {
  const body = (await request.json().catch(() => undefined)) as unknown;
  if (typeof body !== "object" || body === null) return undefined;
  const { email, name } = body as Record<string, unknown>;
  if (typeof email !== "string" || typeof name !== "string") return undefined;
  const invite = { email: email.trim(), name: name.trim() };
  if (!emailPattern.test(invite.email) || !invite.name) return undefined;
  return invite;
}

/**
 * `POST /api/users` with `{ email, name }`: invites someone. Creates the
 * User in the default database connection, with a password nobody is
 * shown, then a password-change ticket, and answers 201 with the User and
 * the ticket's link, for the Administrator to send. A 409 if a User has
 * that email already, having created nothing.
 */
export const POST = forAdministrators(async (request, { management }) => {
  const invite = await inviteRequest(request);
  if (!invite) return refuse(400, "An invite needs an email and a name.");
  let created;
  try {
    created = await management.createUser(invite);
  } catch (error) {
    if (error instanceof ManagementError && error.status === 409) {
      return refuse(409, "A User with that email already exists.");
    }
    throw error;
  }
  const link = await management.createPasswordTicket(created.user_id);
  return Response.json(
    { user: toUserDetails(created), link } satisfies Invitation,
    {
      status: 201,
    },
  );
});
