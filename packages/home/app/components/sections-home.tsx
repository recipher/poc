import type {
  CoveredSummary,
  ManagerSummary,
  WorkerSummary,
} from "@poc/tools/time-home";
import type { NudgeKind } from "@poc/nudge";
import { useNudges } from "@poc/nudge/react-router";
import { useEffect } from "react";
import { useRevalidator } from "react-router";

import { accountFilter, teamAccountFilter } from "../lib/account-filter";
import {
  type AttentionItem,
  filesAttention,
  ownAttention,
  payRunAttention,
  teamAttention,
  unallocatedAttention,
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
import { CoveredWorkersSection } from "./covered-workers-section";
import { FilesHome } from "./files-home";
import { MyWorkSection } from "./my-work-section";
import { OwnTimePanels } from "./own-time-panels";
import { OwnsNothing } from "./owns-nothing";
import { Streamed, type StreamedState } from "./streamed";

type SectionsHomeProps = SectionsHomeData & {
  time: Promise<TimeAnswer>;
  files: Promise<FilesAnswer>;
};

export function SectionsHome(data: SectionsHomeProps) {
  const { accounts, worker } = data.sections;
  if (!accounts && !data.covered && !worker) {
    return data.usesFiles ? (
      <FilesHome name={data.name} files={data.files} />
    ) : (
      <OwnsNothing name={data.name} />
    );
  }
  return <Overview {...data} />;
}

function Overview({ time, files, ...data }: SectionsHomeProps) {
  useNudges({ kinds: nudgeKinds(data) });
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
      ? unasked(
          timeNeeds(data.sections, covers(data.covered)),
          time.answer.asked,
        )
      : { worker: false, managed: false, covered: false };
  const filesMissing =
    !!files.answer &&
    "asked" in files.answer &&
    isFilesUnasked(filesNeeds(data), files.answer.asked);
  const askAgain =
    (!time.waiting && (missing.worker || missing.managed || missing.covered)) ||
    (!files.waiting && filesMissing);
  const { revalidate } = useRevalidator();
  useEffect(() => {
    if (askAgain) void revalidate();
  }, [askAgain, revalidate]);

  return (
    <Briefed
      {...data}
      team={timePart(time, missing.managed, ({ manager }) => manager)}
      coveredTeam={timePart(time, missing.covered, ({ covered }) => covered)}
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
  covered,
  team,
  coveredTeam,
  own,
  inFiles,
  maintenance,
}: SectionsHomeData & {
  team: TimePart<ManagerSummary>;
  coveredTeam: TimePart<CoveredSummary>;
  own: TimePart<WorkerSummary>;
  inFiles: readonly AttentionItem[];
}) {
  const managed = accounts === "unavailable" ? null : accounts;
  const headed =
    [accounts, covered, worker].filter((section) => section !== null).length >
    1;
  const allArchived = managed !== null && managed.active.length === 0;
  const working =
    worker !== null && worker !== "unavailable" && !worker.archived;
  const covering = covers(covered);
  const teamAccount = managed && teamAccountFilter(managed, covering);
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
          teamAccount={teamAccount}
          coversWorkers={covering}
          maintenance={maintenance}
        />
      )}
    </AccountsSection>
  );
  const coveredSection = covered && (
    <CoveredWorkersSection
      key="covered-workers"
      covered={covered}
      team={coveredTeam}
      managesWorkers={managed?.managesWorkers ?? false}
      headed={headed}
      maintenance={maintenance}
    />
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
            ? teamAttention(team.data.attention, teamAccount)
            : []),
          ...(covering && coveredTeam.kind === "data"
            ? unallocatedAttention(coveredTeam.data.attention)
            : []),
          ...(working && own.kind === "data"
            ? ownAttention(own.data.attention)
            : []),
          ...inFiles,
        ]}
      />
      {allArchived && (covering || working)
        ? [coveredSection, myWork, accountsSection]
        : [accountsSection, coveredSection, myWork]}
    </Briefing>
  );
}

const covers = (covered: SectionsHomeData["covered"]) =>
  covered !== null && covered !== "unavailable" && covered.workers.total > 0;

/**
 * The kinds of record these sections go by, for the hats worn in them.
 * Payroll's panels show no Worker, but follow them: an Employer of record is
 * an Account's by the Workers it pays there.
 */
function nudgeKinds({
  sections: { accounts, worker },
  pulse,
  covered,
}: SectionsHomeData): NudgeKind[] {
  const kinds = new Set<NudgeKind>();
  if (accounts || covered) kinds.add("account");
  if (covered || worker || pulse?.workforce) kinds.add("worker");
  if (pulse?.payroll) {
    kinds.add("legal-entity").add("pay-group").add("pay-run").add("worker");
  }
  return [...kinds];
}
