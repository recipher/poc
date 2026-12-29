import { redirect } from "next/navigation";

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
