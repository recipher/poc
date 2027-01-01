import { getSignedInAt } from "@poc/auth/react-router.server";
import { DetailList } from "@poc/ui/components/detail-list";
import { data } from "react-router";

import { Email } from "../components/email";
import { Name } from "../components/name";
import { settingsDataContext } from "../data/settings.server";

import type { Route } from "./+types/info";

export async function loader({ context }: Route.LoaderArgs) {
  const settings = context.get(settingsDataContext);
  return {
    me: await settings.me(),
    impersonating: settings.impersonating,
    emailChangeOff: settings.emailChangeOff,
  };
}

/** Returns 502 on Auth0/Novu failure so the page isn't revalidated. */
export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const settings = context.get(settingsDataContext);
  const intent = form.get("intent");
  if (intent === "rename") {
    const name = String(form.get("name"));
    try {
      const renamed = await settings.rename(name);
      return renamed.ok
        ? { intent: "rename" as const, ok: true as const }
        : {
            intent: "rename" as const,
            ok: false as const,
            failure: renamed.failure,
            values: { name },
          };
    } catch (error) {
      console.error(error);
      return data(
        {
          intent: "rename" as const,
          ok: false as const,
          failure: "failed" as const,
          values: { name },
        },
        { status: 502 },
      );
    }
  }
  if (intent === "startEmailChange") {
    const email = String(form.get("email"));
    try {
      const started = await settings.startEmailChange(email, {
        authTime: getSignedInAt(context),
      });
      return started.ok
        ? {
            intent: "startEmailChange" as const,
            ok: true as const,
            newEmail: started.value.newEmail,
          }
        : {
            intent: "startEmailChange" as const,
            ok: false as const,
            failure: started.failure,
            values: { email },
          };
    } catch (error) {
      console.error(error);
      return data(
        {
          intent: "startEmailChange" as const,
          ok: false as const,
          failure: "failed" as const,
          values: { email },
        },
        { status: 502 },
      );
    }
  }
  if (intent === "cancelEmailChange") {
    return {
      intent: "cancelEmailChange" as const,
      ...(await settings.cancelEmailChange()),
    };
  }
  throw data(null, { status: 400 });
}

export default function Info({ loaderData }: Route.ComponentProps) {
  const { me, impersonating, emailChangeOff } = loaderData;
  return (
    <section aria-labelledby="info-heading" className="flex flex-col gap-4">
      <h2 id="info-heading" className="text-xl font-semibold">
        My Information
      </h2>
      <div className="max-w-xl">
        <DetailList
          details={[
            {
              label: "Name",
              value: <Name name={me.name} impersonating={impersonating} />,
            },
            {
              label: "Email",
              value: (
                <Email
                  name={me.name}
                  email={me.email}
                  pending={me.emailChange}
                  impersonating={impersonating}
                  off={emailChangeOff}
                />
              ),
            },
          ]}
        />
      </div>
    </section>
  );
}
