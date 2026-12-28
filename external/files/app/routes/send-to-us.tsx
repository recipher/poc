import { Link, redirect } from "react-router";

import { SendToUsForm } from "../components/send-to-us-form";
import { askFiles } from "../lib/files-data.server";
import { postedJson } from "../lib/json-request.server";
import { sendToUsRequestSchema } from "../lib/sending";
import type { SendAnswer } from "../lib/use-send";
import { answerParam, sendToUsPath, yourFilesPath } from "../lib/your-files";

import type { Route } from "./+types/send-to-us";

/**
 * What each of the User's Counterparties may send us, or the File request the
 * address says they're answering, `null` once it can't be.
 */
export function loader({ url, context }: Route.LoaderArgs) {
  const answering = url.searchParams.get(answerParam);
  return askFiles(context, async (files) =>
    answering === null
      ? { choices: await files.listToUsChoices() }
      : { request: (await files.readOwnFileRequest(answering)) ?? null },
  );
}

/** Sends us the files the form uploaded, and goes back to their one page. */
export async function action({
  request,
  context,
}: Route.ActionArgs): Promise<Response | SendAnswer> {
  const asked = sendToUsRequestSchema.safeParse(await postedJson(request));
  if (!asked.success) return { failure: "invalid" };
  const sent = await askFiles(context, (files) => files.send(asked.data));
  return sent.ok ? redirect(yourFilesPath) : { failure: sent.failure };
}

export const meta = () => [{ title: "Send files" }];

/** Sending us files, as one of a Counterparty's people. */
export default function SendToUs({ loaderData }: Route.ComponentProps) {
  if (loaderData.request) {
    const { request } = loaderData;
    return <SendToUsForm key={request.id} request={request} />;
  }
  if (loaderData.request === null) {
    return (
      <p className="text-sm text-muted-foreground">
        This file request is closed, or isn’t yours to answer. You can still{" "}
        <Link to={sendToUsPath} className="underline">
          send files without one
        </Link>
        .
      </p>
    );
  }
  const { choices = [] } = loaderData;
  if (choices.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        You don’t exchange files with our operations teams.
      </p>
    );
  }
  return <SendToUsForm choices={choices} />;
}
