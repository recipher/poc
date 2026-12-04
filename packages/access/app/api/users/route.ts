import {
  ManagementError,
  searchLimit,
  usersPerPage,
} from "../../lib/management-client.server";
import {
  type Invitation,
  type InviteRequest,
  pageOf,
  type UserPage,
} from "../../lib/users";
import { forAdministrators, refuse } from "../administrators.server";
import { toUserDetails } from "./details";

/** The furthest page of a search the Management API will give. */
const lastPage = Math.ceil(searchLimit / usersPerPage);

/**
 * `GET /api/users?q=<search>&page=<n>`: a page (one-based) of Users whose
 * name or email matches the search, 20 to a page.
 */
export const GET = forAdministrators(async (request, { management }) => {
  const query = new URL(request.url).searchParams;
  const page = Math.min(pageOf(query.get("page")), lastPage);
  const found = await management.searchUsers({
    search: query.get("q") ?? "",
    page: page - 1,
  });
  const pages = Math.max(
    1,
    Math.ceil(Math.min(found.total, searchLimit) / usersPerPage),
  );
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
