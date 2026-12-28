import type { ManagerSummary, WorkerSummary } from "@poc/tools/time-home";
import type { NudgeKind } from "@poc/nudge";
import { useNudges } from "@poc/nudge/react-router";
import { useEffect } from "react";
import { useRevalidator } from "react-router";

import type { AccountsPulse } from "../data/dashboard.server";
import type { Sections } from "../data/sections.server";
import { accountFilter } from "../lib/account-filter";
import {
  type AttentionItem,
  filesAttention,
  ownAttention,
  payRunAttention,
  teamAttention,
} from "../lib/attention";
import type { FilesAnswer } from "../lib/files-answer.server";
import { filesNeeds, isFilesUnasked } from "../lib/files-needs";
import type { SectionsHomeData } from "../lib/sections-home.server";
import { timeNeeds, unasked } from "../lib/time-needs";
import { type TimePart, timePart } from "../lib/time-part";
import type { TimeAnswer } from "../lib/time-summary.server";
import { AccountsPanels } from "./accounts-panels";
import { AccountsSection } from "./accounts-section";
import { AttentionStrip } from "./attention-strip";
import { Briefing } from "./briefing";
import { FilesHome } from "./files-home";
import { MyWorkSection } from "./my-work-section";
import { OwnTimePanels } from "./own-time-panels";
import { OwnsNothing } from "./owns-nothing";
import { Streamed, type StreamedState } from "./streamed";

type SectionsHomeProps = SectionsHomeData & {
  /** What Time says of the User, for the hats that see it. */
  time: Promise<TimeAnswer>;
  /** What waits for them in Files, if they use it. */
  files: Promise<FilesAnswer>;
};

/**
 * Home for anyone but an Administrator: what needs their attention, then the
 * Accounts they manage, then their own work, with headings only when there
 * are both. Their own work goes first when it goes on and every one of their
 * Accounts is Archived. Someone with neither has only what waits in Files.
 */
export function SectionsHome(data: SectionsHomeProps) {
  const { accounts, worker } = data.sections;
  if (!accounts && !worker) {
    return data.usesFiles ? (
      <FilesHome name={data.name} files={data.files} />
    ) : (
      <OwnsNothing name={data.name} />
    );
  }
  return <Overview {...data} />;
}

function Overview({ time, files, ...data }: SectionsHomeProps) {
  useNudges({ kinds: nudgeKinds(data.sections, data.pulse) });
  return (
    <Streamed from={time}>
      {(time) => (
        <Streamed from={files}>
          {(files) => <Answered {...data} time={time} files={files} />}
        </Streamed>
      )}
    </Streamed>
  );
}

/**
 * The sections with Time's parts and Files' lines, each only while what its
 * App was asked for is still what it's needed for: never one Account's under
 * another's name. A Nudge can change that, as when an Account is Archived or
 * FGA answers again, and asks neither App, so this does.
 */
function Answered({
  time,
  files,
  ...data
}: SectionsHomeData & {
  time: StreamedState<TimeAnswer>;
  files: StreamedState<FilesAnswer>;
}) {
  const missing =
    time.answer && "asked" in time.answer
      ? unasked(timeNeeds(data.sections), time.answer.asked)
      : { worker: false, managed: false };
  const filesMissing =
    !!files.answer &&
    "asked" in files.answer &&
    isFilesUnasked(filesNeeds(data), files.answer.asked);
  const askAgain =
    (!time.waiting && (missing.worker || missing.managed)) ||
    (!files.waiting && filesMissing);
  const { revalidate } = useRevalidator();
  useEffect(() => {
    if (askAgain) void revalidate();
  }, [askAgain, revalidate]);

  return (
    <Briefed
      {...data}
      team={timePart(time, missing.managed, ({ manager }) => manager)}
      own={timePart(time, missing.worker, ({ worker }) => worker)}
      inFiles={
        files.answer?.kind === "data" && !filesMissing
          ? filesAttention(files.answer.data)
          : []
      }
    />
  );
}

function Briefed({
  sections: { accounts, worker },
  pulse,
  team,
  own,
  inFiles,
  maintenance,
}: SectionsHomeData & {
  team: TimePart<ManagerSummary>;
  own: TimePart<WorkerSummary>;
  /** What waits in Files: nothing while that isn't known. */
  inFiles: readonly AttentionItem[];
}) {
  const managed = accounts === "unavailable" ? null : accounts;
  const headed = accounts !== null && worker !== null;
  const allArchived = managed !== null && managed.active.length === 0;
  const working =
    worker !== null && worker !== "unavailable" && !worker.archived;
  const accountsSection = accounts && (
    <AccountsSection
      key="accounts"
      accounts={accounts}
      headed={headed}
      maintenance={maintenance}
    >
      {managed && pulse && (
        <AccountsPanels
          accounts={managed}
          pulse={pulse}
          team={team}
          maintenance={maintenance}
        />
      )}
    </AccountsSection>
  );
  const myWork = worker && (
    <MyWorkSection
      key="my-work"
      worker={worker}
      headed={headed}
      maintenance={maintenance}
    >
      <OwnTimePanels own={own} />
    </MyWorkSection>
  );
  return (
    <Briefing>
      <AttentionStrip
        items={[
          ...(managed && pulse?.payroll
            ? payRunAttention(pulse.payroll.payRuns, accountFilter(managed))
            : []),
          ...(managed && pulse?.workforce && team.kind === "data"
            ? teamAttention(team.data.attention, accountFilter(managed))
            : []),
          ...(working && own.kind === "data"
            ? ownAttention(own.data.attention)
            : []),
          ...inFiles,
        ]}
      />
      {allArchived && working
        ? [myWork, accountsSection]
        : [accountsSection, myWork]}
    </Briefing>
  );
}

/**
 * The kinds of record these sections go by, for the hats worn in them.
 * Payroll's panels show no Worker, but follow them: an Employer of record is
 * an Account's by the Workers it pays there.
 */
function nudgeKinds(
  { accounts, worker }: Sections,
  pulse: AccountsPulse | null,
): NudgeKind[] {
  const kinds = new Set<NudgeKind>();
  if (accounts) kinds.add("account");
  if (worker || pulse?.workforce) kinds.add("worker");
  if (pulse?.payroll) {
    kinds.add("legal-entity").add("pay-group").add("pay-run").add("worker");
  }
  return [...kinds];
}
