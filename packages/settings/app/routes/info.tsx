import { settingsDataContext } from "../data/settings.server";

import type { Route } from "./+types/info";

export async function loader({ context }: Route.LoaderArgs) {
  return { me: await context.get(settingsDataContext).me() };
}

/**
 * My Information: the User's name and email (the Impersonated User's
 * during an Impersonation), read-only for now.
 */
export default function Info({ loaderData }: Route.ComponentProps) {
  const { me } = loaderData;
  return (
    <section aria-labelledby="info-heading" className="flex flex-col gap-4">
      <h2 id="info-heading" className="text-xl font-semibold">
        My Information
      </h2>
      <dl className="grid max-w-xl grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Name</dt>
        <dd>{me.name}</dd>
        <dt className="text-muted-foreground">Email</dt>
        <dd>{me.email}</dd>
      </dl>
    </section>
  );
}
