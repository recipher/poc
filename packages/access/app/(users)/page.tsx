import { redirect } from "next/navigation";

/** Access's `/`, where its entry lands: the list of Users. */
export default function AccessPage(): never {
  redirect("/users");
}
