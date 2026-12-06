import { AccountForm } from "../components/account-form";
import { accountDataContext } from "../data/accounts.server";
import { readAccount, toAccount } from "../lib/account-form.server";
import { useListSearch } from "../lib/search";
import {
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";

import type { Route } from "./+types/account-new";

export async function action({ request, context }: Route.ActionArgs) {
  const submitted = await readAccount(request);
  if (!submitted.ok) return submitted.response;

  const added = await context
    .get(accountDataContext)
    .addAccount(submitted.input);
  return toAccount(request, added.value.id);
}

/** Keeps the form as it was, with an error toast, if the save fails. */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const name = (await request.clone().formData()).get("name");
  return toastUnexpectedFailure(serverAction, `Couldn't save ${name}`);
}

export function meta() {
  return [{ title: "New account" }];
}

/** A blank Account to add, beside the list. */
export default function AccountNew({ actionData }: Route.ComponentProps) {
  const search = useListSearch();
  useSubmissionToast((submitted) => `Saved ${submitted.get("name")}`);

  return (
    <AccountForm
      title="New account"
      invalid={actionData && "errors" in actionData ? actionData : undefined}
      cancelTo={{ pathname: "/", search }}
    />
  );
}
