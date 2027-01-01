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
    total: found.total,
  } satisfies UserPage);
});

async function inviteRequest(
  request: Request,
): Promise<InviteRequest | undefined> {
  const body = (await request.json().catch(() => undefined)) as unknown;
  if (typeof body !== "object" || body === null) return undefined;
  const { email, name } = body as Record<string, unknown>;
  if (typeof email !== "string" || typeof name !== "string") return undefined;
  const invite = { email: email.trim(), name: name.trim() };
  if (Object.keys(checkInvite(invite)).length) return undefined;
  return invite;
}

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
