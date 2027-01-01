import { CheckCircleIcon, UsersIcon } from "@heroicons/react/20/solid";
import { BesideListProvider } from "@poc/ui/lib/beside-list";
import type { Noun } from "@poc/ui/lib/noun";
import {
  CouldntLoad,
  EmptyState,
  NoMatch,
  NothingChosen,
  NothingYet,
  RecordNotFound,
} from "@poc/ui/patterns/empty-state";
import { useState } from "react";

const worker: Noun = { one: "Worker", many: "Workers", a: "a", it: "they" };

/** As wide as a list's column. */
function Column({ children }: { children: React.ReactNode }) {
  return <div className="w-84 border-x">{children}</div>;
}

export function NoMatchBySearch() {
  return (
    <Column>
      <NoMatch noun={worker} query="smith" onClear={() => {}} />
    </Column>
  );
}

export function NoMatchByFilters() {
  return (
    <Column>
      <NoMatch noun={worker} filters={["EOR", "Portugal"]} onClear={() => {}} />
    </Column>
  );
}

export function NoMatchByBoth() {
  return (
    <Column>
      <NoMatch
        noun={worker}
        query="smith"
        filters={["EOR", "Portugal"]}
        onClear={() => {}}
      />
    </Column>
  );
}

export function NoMatchByALongWord() {
  return (
    <Column>
      <NoMatch
        noun={worker}
        query="Donaudampfschifffahrtsgesellschaftskapitänswitwenrente"
        onClear={() => {}}
      />
    </Column>
  );
}

export function NoMatchArchived() {
  return (
    <Column>
      <NoMatch noun={worker} filters={["Archived"]} onClear={() => {}} />
    </Column>
  );
}

export function NothingYetToAddTo() {
  return (
    <NothingYet
      icon={UsersIcon}
      noun={worker}
      renderAdd={(props) => <a href="#new" {...props} />}
    />
  );
}

export function NothingYetToSee() {
  return (
    <NothingYet
      icon={UsersIcon}
      noun={worker}
      line="Workers appear here once your HR teams cover them."
    />
  );
}

export function NothingWaiting() {
  return (
    <NothingYet
      icon={CheckCircleIcon}
      noun={{ many: "requests" }}
      waiting="to decide"
    />
  );
}

export function NothingToShow() {
  return <NothingChosen icon={UsersIcon} noun={worker} />;
}

export function ListCouldntLoad() {
  const [tries, setTries] = useState(0);
  return tries ? (
    <p>Tried again</p>
  ) : (
    <CouldntLoad noun={worker} onRetry={() => setTries(1)} />
  );
}

export function ListTryingAgain() {
  return <CouldntLoad noun={worker} retrying onRetry={() => {}} />;
}

export function PartCouldntLoad() {
  return <CouldntLoad part noun={{ many: "Notes" }} onRetry={() => {}} />;
}

export function NotFoundBesideItsList() {
  return (
    <BesideListProvider value>
      <RecordNotFound icon={UsersIcon} noun={worker} />
    </BesideListProvider>
  );
}

export function NotFoundOnItsOwn() {
  return <RecordNotFound icon={UsersIcon} noun={worker} />;
}

export function OfItsOwnWords() {
  return <EmptyState icon={CheckCircleIcon}>You’re all caught up</EmptyState>;
}
