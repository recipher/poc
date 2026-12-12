import { CalendarDaysIcon } from "@heroicons/react/20/solid";
import { EmptyState } from "@poc/ui/components/empty-state";
import { TabBar } from "@poc/ui/components/tab-bar";

/**
 * What Time will hold for a Worker, under their header: a greyed Leave ·
 * Absence · Timesheets strip, whose tabs can't be followed and have no
 * routes yet, over an empty state.
 */
export function WhatsComing() {
  return (
    <>
      <TabBar
        label="Worker"
        tabs={["Leave", "Absence", "Timesheets"].map((label) => ({
          label,
          disabled: true,
        }))}
        // No tab has a page yet, so none is ever a link.
        renderLink={() => <></>}
      />
      <EmptyState icon={CalendarDaysIcon}>
        Leave, absence and timesheets will show here.
      </EmptyState>
    </>
  );
}
