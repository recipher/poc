import { appLabel } from "@poc/chrome/apps";
import { filesToDoPage } from "@poc/chrome/record-pages";

import { filesAttention } from "../lib/attention";
import type { FilesAnswer } from "../lib/files-answer.server";
import { LoadingLines, MaintenanceNotice, WakingUp } from "./app-notice";
import { AttentionStrip } from "./attention-strip";
import { Greeting } from "./greeting";
import { QuickLink } from "./section";
import { Streamed, type StreamedState } from "./streamed";
import { TryAgain } from "./try-again";

const label = appLabel("files");

/**
 * For a User with neither an Account nor a Worker who can use Files, as one
 * of our staff or a Payroll provider member may be: what waits for them
 * there, or that nothing does.
 */
export function FilesHome({
  name,
  files,
}: {
  name: string | undefined;
  files: Promise<FilesAnswer>;
}) {
  return (
    <Greeting name={name}>
      <div className="flex flex-col items-start gap-4 pt-2 text-sm">
        <Streamed from={files}>{(state) => <Waiting {...state} />}</Streamed>
      </div>
    </Greeting>
  );
}

function Waiting({ answer, waiting, slow }: StreamedState<FilesAnswer>) {
  switch (answer?.kind) {
    case undefined:
      return (
        <div className="w-full">
          <LoadingLines />
          {slow && <WakingUp app={label} />}
        </div>
      );
    case "failed":
      return (
        <>
          <div role="alert" className="flex items-center gap-4">
            <p className="text-muted-foreground">
              Home couldn’t check what’s waiting for you in Files.
            </p>
            <TryAgain waiting={waiting} />
          </div>
          {slow && <WakingUp app={label} />}
        </>
      );
    case "maintenance":
      return <MaintenanceNotice app={label} {...answer} />;
    // Trying again won't help, but Files itself may open.
    case "absent":
      return (
        <>
          <p className="text-muted-foreground">
            Home can’t show what’s waiting for you in Files yet.
          </p>
          <OpenFiles />
        </>
      );
    case "data": {
      const items = filesAttention(answer.data);
      return items.length > 0 ? (
        <AttentionStrip items={items} />
      ) : (
        <>
          <p className="text-muted-foreground">
            Nothing is waiting for you in Files.
          </p>
          <OpenFiles />
        </>
      );
    }
  }
}

/** Files, wherever it opens for them. */
const OpenFiles = () => <QuickLink {...filesToDoPage}>Open Files</QuickLink>;
