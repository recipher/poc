import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { RestoreButton } from "@poc/ui/patterns/restore-button";
import { useSubmission } from "@poc/ui/react-router";
import { Form } from "react-router";

import type { HolidayWithSynced } from "../data/holidays.server";
import { askedField } from "../lib/holiday-toasts";
import { fieldText, syncedDifferences } from "../lib/synced";

/**
 * Restores the Holiday, asking first only where a Corrected one has something
 * to lose: its edits, or itself, as a restore Drops one HolidayAPI no longer
 * lists. A Removed one untouched by hand loses nothing, even when it's Dropped.
 */
export function RestoreHoliday({
  holiday,
  regionNames,
}: {
  holiday: HolidayWithSynced;
  regionNames: ReadonlyMap<string, string>;
}) {
  const restoring = useSubmission({ intent: "restore" });
  const { synced } = holiday;
  const edits = synced ? syncedDifferences(holiday, synced, regionNames) : [];
  const dropping = synced !== null && !synced.listed;
  const name = <input type="hidden" name="name" value={holiday.name} />;

  if (edits.length === 0 && !(dropping && holiday.corrected)) {
    return (
      <Form method="post">
        {name}
        <RestoreButton saving={restoring.running} />
      </Form>
    );
  }

  return (
    <ConfirmDialog
      trigger={<RestoreButton type="button" />}
      verb="Restore"
      record={holiday.name}
      irreversible={dropping}
      text={
        <>
          {edits.length > 0 && (
            <>
              <p>It goes back to Sync, undoing these edits:</p>
              <ul className="flex list-disc flex-col gap-1 pl-5 text-foreground">
                {edits.map(({ field, label, text }) => (
                  <li key={field}>
                    {label}: {fieldText(holiday, field, regionNames)} → {text}
                  </li>
                ))}
              </ul>
            </>
          )}
          <p>
            {dropping
              ? "HolidayAPI no longer lists it, so restoring it Drops it. You can’t undo this."
              : "You can edit it again."}
          </p>
        </>
      }
      {...restoring}
      renderForm={({ children, ...props }) => (
        <Form method="post" {...props}>
          <input type="hidden" name="intent" value="restore" />
          <input type="hidden" name={askedField} />
          {name}
          {children}
        </Form>
      )}
    />
  );
}
