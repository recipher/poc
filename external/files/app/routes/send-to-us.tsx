import { redirect } from "react-router";

import { SendToUsForm } from "../components/send-to-us-form";
import { askFiles } from "../lib/files-data.server";
import { sendToUsRequestSchema } from "../lib/sending";
import type { SendAnswer } from "../lib/use-send";
import { yourFilesPath } from "../lib/your-files";

import type { Route } from "./+types/send-to-us";

/** What each of the User's Counterparties may send us. */
export async function loader({ context }: Route.LoaderArgs) {
  return {
    choices: await askFiles(context, (files) => files.listToUsChoices()),
  };
}

/** Sends us the files the form uploaded, and goes back to their one page. */
export async function action({
  request,
  context,
}: Route.ActionArgs): Promise<Response | SendAnswer> {
  const asked = sendToUsRequestSchema.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!asked.success) return { failure: "invalid" };
  const sent = await askFiles(context, (files) => files.send(asked.data));
  return sent.ok ? redirect(yourFilesPath) : { failure: sent.failure };
}

export const meta = () => [{ title: "Send files" }];

/** Sending us files, as one of a Counterparty's people. */
export default function SendToUs({ loaderData }: Route.ComponentProps) {
  const { choices } = loaderData;
  if (choices.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        You don’t exchange files with our operations teams.
      </p>
    );
  }
  return <SendToUsForm choices={choices} />;
}
