import { CalendarDaysIcon } from "@heroicons/react/20/solid";
import { EmptyState } from "@poc/ui/components/empty-state";
import { TabBar } from "@poc/ui/components/tab-bar";

/**
 * Leave, Absence and Timesheets under a Worker's header: a greyed strip of
 * tabs that can't be followed and have no routes, over an empty state.
 */
export function WhatsComing() {
  return (
    <>
      <TabBar
        label="Worker"
        tabs={["Leave", "Absence", "Timesheets"].map((label) => ({
          label,
          disabled: true as const,
        }))}
      />
      <EmptyState icon={CalendarDaysIcon}>
        Leave, absence and timesheets will show here.
      </EmptyState>
    </>
  );
}
