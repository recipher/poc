import { Link, redirect } from "react-router";

import { SendToUsForm } from "../components/send-to-us-form";
import { askFiles } from "../lib/files-data.server";
import { postedJson } from "../lib/json-request.server";
import { sendToUsRequestSchema } from "../lib/sending";
import type { SendAnswer } from "../lib/use-send";
import { answerParam, sendToUsPath, yourFilesPath } from "../lib/your-files";

import type { Route } from "./+types/send-to-us";

export function loader({ url, context }: Route.LoaderArgs) {
  const answering = url.searchParams.get(answerParam);
  return askFiles(context, async (files) =>
    answering === null
      ? { choices: await files.listToUsChoices() }
      : { request: (await files.readOwnFileRequest(answering)) ?? null },
  );
}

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

export default function SendToUs({ loaderData }: Route.ComponentProps) {
  if (loaderData.request) {
    const { request } = loaderData;
    return <SendToUsForm key={request.id} request={request} />;
  }
  if (loaderData.request === null) {
    return (
      <p className="text-sm text-muted-foreground">
        This File request is closed, or isn’t yours to answer. You can still{" "}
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
        You don’t exchange files with our Operations teams.
      </p>
    );
  }
  return <SendToUsForm choices={choices} />;
}
