import { tuples } from "../../lib/fga.server";
import { ManagementError } from "../../lib/management-client.server";
import { checkInvite } from "../../lib/invite-checks";
import { mayManageAdministrators } from "../../lib/gate.server";
import { readAdministrators } from "../../lib/permissions.server";
import {
  administratorsOf,
  type Invitation,
  type InviteRequest,
  sizeOf,
  type UserPage,
} from "../../lib/users";
import { forAdministrators, refuse } from "../administrators.server";
import { searchPage } from "../search-page.server";
import { administratorsPage } from "./administrators.server";
import { toUserDetails } from "./details";

/**
 * `GET /api/users?administrators=1&q=<search>&page=<n>&size=<n>`: a page
 * (one-based) of Users whose name or email matches the search, `size` to a
 * page (10 unless it says), each marked if they're an Administrator. A page
 * past the end gives the last page (see `searchPage`).
 *
 * With `administrators=1`, only the Administrators: every email FGA holds
 * as one, looked up in Auth0, then those with no User yet, which Access
 * searches and pages itself (`administratorsPage`), and whether the
 * signed-in Administrator may remove one. Either way FGA's
 * Administrators are read afresh, with higher consistency: 503 when FGA is
 * unavailable.
 */
export const GET = forAdministrators(async (request, { user, management }) => {
  const query = new URL(request.url).searchParams;
  const search = query.get("q") ?? "";
  const size = sizeOf(query.get("size"));
  const asked = query.get("page");
  if (administratorsOf(query.get("administrators"))) {
    const [emails, canManageAdministrators] = await Promise.all([
      readAdministrators(tuples().reader),
      mayManageAdministrators(user.email),
    ]);
    return Response.json({
      ...(await administratorsPage(management, emails, {
        search,
        asked,
        size,
      })),
      canManageAdministrators,
    } satisfies UserPage);
  }
  const [{ found, page, pages }, administrators] = await Promise.all([
    searchPage(asked, size, (page) =>
      management.searchUsers({ search, page, perPage: size }),
    ),
    readAdministrators(tuples().reader),
  ]);
  const isAdministrator = new Set(administrators);
  return Response.json({
    users: found.users.map((user) => {
      const details = toUserDetails(user);
      return {
        ...details,
        administrator: isAdministrator.has(details.email.toLowerCase()),
      };
    }),
    emails: [],
    page,
    pages,
  } satisfies UserPage);
});

/** `POST /api/users`'s body, trimmed, or undefined if it isn't one. */
async function inviteRequest(
  request: Request,
): Promise<InviteRequest | undefined> {
  const body = (await request.json().catch(() => undefined)) as unknown;
  if (typeof body !== "object" || body === null) return undefined;
  const { email, name } = body as Record<string, unknown>;
  if (typeof email !== "string" || typeof name !== "string") return undefined;
  const invite = { email: email.trim(), name: name.trim() };
  // The same check the Invite form makes before it sends.
  if (Object.keys(checkInvite(invite)).length) return undefined;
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
