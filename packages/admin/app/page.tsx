import { redirect } from "next/navigation";

/** Admin's `/`, where its entry lands: the list of Users. */
export default function AdminPage(): never {
  redirect("/users");
}
