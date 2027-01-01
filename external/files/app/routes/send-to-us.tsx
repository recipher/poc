import { DocumentIcon, InboxArrowDownIcon } from "@heroicons/react/20/solid";
import { EmptyState } from "@poc/ui/patterns/empty-state";
import { Link, redirect } from "react-router";

import { BackTo } from "../components/back-to";
import { SendToUsForm } from "../components/send-to-us-form";
import type { OwnFileRequest, ToUsChoice } from "../data/files.server";
import { askFiles } from "../lib/files-data.server";
import { postedJson } from "../lib/json-request.server";
import { sendToUsRequestSchema } from "../lib/sending";
import type { SendAnswer } from "../lib/use-send";
import { answerParam, sendToUsPath, yourFilesPath } from "../lib/your-files";
import { sentToast } from "../lib/files-toasts";
import { toastSave } from "../lib/toast-save";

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

export async function clientAction({ serverAction }: Route.ClientActionArgs) {
  return toastSave(serverAction, sentToast);
}

export const meta = () => [{ title: "Send files" }];

export default function SendToUs({ loaderData }: Route.ComponentProps) {
  return (
    <div className="flex flex-col gap-6">
      <BackTo place="Your files" to={yourFilesPath} />
      <Sending {...loaderData} />
    </div>
  );
}

function Sending({
  request,
  choices = [],
}: {
  request?: OwnFileRequest | null;
  choices?: readonly ToUsChoice[];
}) {
  if (request) return <SendToUsForm key={request.id} request={request} />;
  if (request === null) {
    return (
      <EmptyState icon={InboxArrowDownIcon}>
        This File request is closed, or isn’t yours to answer. You can still{" "}
        <Link to={sendToUsPath} className="underline">
          send files without one
        </Link>
        .
      </EmptyState>
    );
  }
  if (choices.length === 0) {
    return (
      <EmptyState icon={DocumentIcon}>
        You don’t exchange files with our Operations teams
      </EmptyState>
    );
  }
  return <SendToUsForm choices={choices} />;
}
