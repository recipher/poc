import { ManagementError } from "../../lib/management-client.server";
import {
  type Invitation,
  type InviteRequest,
  sizeOf,
  type UserPage,
} from "../../lib/users";
import { forAdministrators, refuse } from "../administrators.server";
import { searchPage } from "../search-page.server";
import { toUserDetails } from "./details";

/**
 * `GET /api/users?q=<search>&page=<n>&size=<n>`: a page (one-based) of Users
 * whose name or email matches the search, `size` to a page (10 unless it
 * says). A page past the end gives the last page (see `searchPage`).
 */
export const GET = forAdministrators(async (request, { management }) => {
  const query = new URL(request.url).searchParams;
  const search = query.get("q") ?? "";
  const size = sizeOf(query.get("size"));
  const { found, page, pages } = await searchPage(
    query.get("page"),
    size,
    (page) => management.searchUsers({ search, page, perPage: size }),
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
