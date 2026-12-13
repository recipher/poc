import { redirect } from "react-router";

import { sectionsOf } from "../lib/sections.server";

import type { Route } from "./+types/my-time";

/**
 * My time, for the User's own Worker, in the Leave year `:year` starts in.
 * A User who owns no Worker has no My time, so goes to `/`, which opens
 * the section they do have.
 */
export async function loader({ context }: Route.LoaderArgs) {
  const { myTime } = await sectionsOf(context);
  if (!myTime) throw redirect("/");
  return null;
}

export function meta() {
  return [{ title: "My time" }];
}

/** My time: for now, its heading alone. */
export default function MyTime() {
  return (
    <main className="flex flex-1 flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">My time</h1>
    </main>
  );
}
