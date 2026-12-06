import { redirect } from "next/navigation";

/**
 * The list lives at `/`: send `/users` there, keeping any search, page and
 * size.
 */
export default async function UsersRedirect({
  searchParams,
}: PageProps<"/users">): Promise<never> {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(await searchParams)) {
    for (const each of [value ?? []].flat()) params.append(name, each);
  }
  const search = params.toString();
  redirect(search ? `/?${search}` : "/");
}
