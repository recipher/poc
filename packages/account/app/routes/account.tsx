import { PencilIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { ArchiveDialog } from "@poc/ui/patterns/confirm-dialog";
import { ProfileSplit } from "@poc/ui/patterns/profile-split";
import { RecordHeader } from "@poc/ui/patterns/record-header";
import { RecordProfile } from "@poc/ui/patterns/record-profile";
import { RestoreButton } from "@poc/ui/patterns/restore-button";
import { TabBar } from "@poc/ui/components/tab-bar";
import { useNudges } from "@poc/nudge/react-router";
import { askFga, recordActions } from "@poc/fga/react-router.server";
import { data, Form, Link, Outlet, useLocation } from "react-router";

import { accountIdentity } from "../components/account-identity";
import { AccountNotFound } from "../components/account-not-found";
import { accountDataContext } from "../data/accounts.server";
import { accountPageActions } from "../lib/account-actions.server";
import { toAccount } from "../lib/account-form.server";
import { accountToasts } from "../lib/account-toasts";
import { accountNoun } from "../lib/noun";
import {
  toastSubmission,
  useOneRecord,
  useOwnFormAction,
  useSubmission,
} from "@poc/ui/react-router";
import { useListSearch } from "../lib/search";

import type { Route } from "./+types/account";

/**
 * The Account's tabs, each a child route at the Account's address plus
 * `path`, and current there and below (Holidays' years). Another tab is
 * another child route and another entry here.
 * Workers shows only to a User who may view the Account's Workers
 * (`can_view_workers`): a Payroll manager (ADR 0062) or an Account team
 * member (ADR 0123) may not.
 */
const tabs = [
  { label: "Workers", path: "", workers: true },
  { label: "Legal Entities", path: "/legal-entities" },
  { label: "Holidays", path: "/holidays" },
  { label: "Notes", path: "/notes" },
  { label: "Account members", path: "/members" },
  { label: "Changes", path: "/changes" },
];

/**
 * The Account, and what the User may do with it, from one BatchCheck: Not
 * found if they may not view it. It's `findAccountAs`, as `get_account`
 * asks it, so the page and the Tool can't disagree on who may view it.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const viewed = await askFga(context, (asker) =>
    context
      .get(accountDataContext)
      .findAccountAs(asker, params.id, [
        ...accountPageActions,
        "can_view_workers",
      ]),
  );
  if (!viewed) throw data(null, { status: 404 });
  const { may, ...account } = viewed;
  return { account, may };
}

/**
 * Archives or restores the Account, as the form's `intent` says, if FGA,
 * asked with `HIGHER_CONSISTENCY`, says the User may Archive it.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const { can_archive } = await recordActions(
    context,
    `account:${params.id}`,
    ["can_archive"],
    { mutation: true },
  );
  if (!can_archive) throw data(null, { status: 403 });
  const intent = (await request.formData()).get("intent");
  const accounts = context.get(accountDataContext);
  const written =
    intent === "archive"
      ? await accounts.archiveAccount(params.id)
      : intent === "restore"
        ? await accounts.restoreAccount(params.id)
        : undefined;
  if (!written) throw data(null, { status: 400 });
  if (!written.ok) throw data(null, { status: 404 });
  return toAccount(request, params.id);
}

/**
 * Says it Archived or restored the Account once it's done, or keeps the
 * page as it was if it fails, saying so in the Archive dialog or a toast.
 * Each form submits the Account's `name` for them.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, accountToasts);
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.account.name ?? "Accounts" }];
}

/**
 * An Account's page: its header, with the actions FGA allows (Edit and
 * Archive, or Restore once Archived) and the Account's details, above its
 * tabs, so the details show on every tab, and the current tab below them.
 * When it's the User's only Account, its profile is the profile split's
 * left pane and its tabs the right, with no way back to a list.
 */
export default function Account({ loaderData }: Route.ComponentProps) {
  const { account, may } = loaderData;
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useListSearch();
  const action = useOwnFormAction();
  const oneAccount = useOneRecord();
  const archiving = useSubmission({ intent: "archive" });
  const restoring = useSubmission({ intent: "restore" });
  const base = `/accounts/${account.id}`;
  // Changes to this Account show without a reload; other Accounts' don't
  // refetch it.
  useNudges({ kinds: ["account"], id: account.id });

  const identity = {
    ...accountIdentity(account),
    actions: account.archived
      ? // Restoring is quick to undo, so it doesn't ask.
        may.can_archive && (
          <Form method="post" action={action}>
            <input type="hidden" name="name" value={account.name} />
            <RestoreButton saving={restoring.running} />
          </Form>
        )
      : (may.can_edit || may.can_archive) && (
          <div className="flex gap-2">
            {may.can_edit && (
              <Button variant="outline" size="sm" asChild>
                <Link to={{ pathname: `/accounts/${account.id}/edit`, search }}>
                  <PencilIcon aria-hidden className="size-4" />
                  Edit
                </Link>
              </Button>
            )}
            {may.can_archive && (
              <ArchiveDialog
                noun={accountNoun}
                name={account.name}
                {...archiving}
                renderForm={({ children, ...props }) => (
                  <Form method="post" action={action} {...props}>
                    <input type="hidden" name="intent" value="archive" />
                    <input type="hidden" name="name" value={account.name} />
                    {children}
                  </Form>
                )}
              />
            )}
          </div>
        ),
  };
  const tabBar = (
    <TabBar
      label="Account"
      tabs={tabs
        .filter((tab) => !tab.workers || may.can_view_workers)
        .map((tab) => ({
          label: tab.label,
          href: `${base}${tab.path}${search}`,
          current:
            path === `${base}${tab.path}` ||
            (tab.path !== "" && path.startsWith(`${base}${tab.path}/`)),
        }))}
      renderLink={({ href, ...props }) => <Link to={href} {...props} />}
    />
  );

  if (oneAccount) {
    return (
      <ProfileSplit label="Account" profile={<RecordProfile {...identity} />}>
        {tabBar}
        <Outlet />
      </ProfileSplit>
    );
  }
  return (
    <article className="flex flex-col gap-4">
      <RecordHeader {...identity} />
      {tabBar}
      <Outlet />
    </article>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <AccountNotFound error={error} />;
}
