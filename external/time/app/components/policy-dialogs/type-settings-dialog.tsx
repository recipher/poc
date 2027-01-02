import { useState } from "react";
import type { Resolved } from "../../lib/effective-policy";
import { standardDayMinutes } from "../../lib/working-days";
import {
  type FullTimeWeek,
  type PolicyEntry,
  type Type,
  type TypeSettings,
} from "../../lib/policies";
import { type LeaveYear } from "../../lib/leave-year-setting";
import { type FormCheck } from "../../lib/dialog-form";
import { FormDialog } from "../form-dialog";
import {
  type Listing,
  settingsDescription,
  standingOf,
  titleName,
  type NamedPolicy,
} from "./dialog-values";
import { casesDescription, casesTitle } from "./case-values";
import { CasesForm } from "./cases-dialog";
import { TypeSettingsForm } from "./type-settings-form";

export function TypeSettingsDialog({
  type,
  policy,
  entry,
  above,
  typeName,
  types = [],
  leaveYear,
  open,
  onOpenChange,
  check,
  standardDay = standardDayMinutes,
  fullTimeWeek = null,
  yearsScaleUp = false,
  replaces = false,
}: {
  type: Type;
  policy: NamedPolicy;
  entry: PolicyEntry | undefined;
  above: Resolved<NamedPolicy> | undefined;
  typeName: (typeId: string) => string | undefined;
  types?: readonly Type[];
  leaveYear: LeaveYear;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  check?: FormCheck<TypeSettings>;
  standardDay?: number;
  fullTimeWeek?: FullTimeWeek | null;
  yearsScaleUp?: boolean;
  replaces?: boolean;
}) {
  const close = () => {
    setListing(undefined);
    onOpenChange(false);
  };
  // Its Cases, listed for the first time, with what's typed of the rest.
  const [listing, setListing] = useState<
    Listing & { shown: boolean; typed: boolean }
  >();
  const lists = listing?.shown === true;
  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title={
        lists
          ? casesTitle(type, policy)
          : `${type.name} in ${titleName(policy)}`
      }
      pageTitle={lists ? `${type.name}’s Cases` : undefined}
      description={
        lists
          ? `${casesDescription} Nothing is saved until this is.`
          : settingsDescription(type, policy, entry, above, typeName)
      }
    >
      {open && listing && (
        <div hidden={!lists}>
          <CasesForm
            key={listing.unit}
            type={type}
            unit={listing.unit}
            dayCount={listing.dayCount}
            sends={listing.sends}
            cases={listing.cases}
            blank={listing.blank}
            shown={lists}
            typedBefore={listing.typed}
            standing={standingOf(entry, above)}
            above={above}
            close={close}
            check={check}
            onBack={(typed) => setListing({ ...listing, shown: false, typed })}
          />
        </div>
      )}
      {open && (
        // Kept while its Cases are listed, to come back to as it was.
        <div hidden={lists}>
          <TypeSettingsForm
            type={type}
            policy={policy}
            entry={entry}
            above={above}
            types={types}
            leaveYear={leaveYear}
            close={close}
            check={check}
            standardDay={standardDay}
            fullTimeWeek={fullTimeWeek}
            yearsScaleUp={yearsScaleUp}
            replaces={replaces}
            shown={!lists}
            typedBefore={listing?.typed === true}
            onList={(next, typed) =>
              setListing({ ...next, shown: true, typed })
            }
          />
        </div>
      )}
    </FormDialog>
  );
}
