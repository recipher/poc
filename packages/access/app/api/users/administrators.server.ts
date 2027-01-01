import type {
  ManagementClient,
  ManagementUser,
} from "../../lib/management-client.server";
import { type ListedUser, pageOf, type UserPage } from "../../lib/users";
import { toUserDetails } from "./details";

const lookupsAtOnce = 5;

async function eachLimited<T, R>(
  items: T[],
  atOnce: number,
  work: (item: T) => Promise<R>,
) {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index] as T);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(atOnce, items.length) }, worker),
  );
  return results;
}

const byText = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: "base" });

/** Searches and pages Administrators in memory because Auth0's search can't filter by a list of emails and FGA doesn't search. */
export async function administratorsPage(
  management: ManagementClient,
  emails: string[],
  {
    search,
    asked,
    size,
  }: { search: string; asked: string | null; size: number },
): Promise<UserPage> {
  const found = await eachLimited(emails, lookupsAtOnce, (email) =>
    management.findUsersByEmail(email),
  );
  const term = search.trim().toLowerCase();
  const holds = (text: string) => text.toLowerCase().includes(term);
  const users: ListedUser[] = found
    .flat()
    .map((user: ManagementUser) => ({
      ...toUserDetails(user),
      administrator: true,
    }))
    .filter((user) => holds(user.name) || holds(user.email))
    .sort((a, b) => byText(a.name || a.email, b.name || b.email));
  const userless = emails
    .filter((email, index) => found[index]?.length === 0 && holds(email))
    .sort(byText);

  const total = users.length + userless.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pageOf(asked), pages);
  const start = (page - 1) * size;
  const end = start + size;
  return {
    users: users.slice(start, end),
    emails: userless.slice(
      Math.max(0, start - users.length),
      Math.max(0, end - users.length),
    ),
    page,
    pages,
    total,
  };
}
