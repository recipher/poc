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
import { FormDialog } from "./dialog-parts";
import {
  type Listing,
  settingsDescription,
  titleName,
  type NamedPolicy,
} from "./dialog-values";
import { casesDescription, casesTitle } from "./case-values";
import { CasesForm } from "./cases-dialog";
import { TypeSettingsForm } from "./type-settings-form";

/**
 * Sets `type`'s settings in `policy` but for those with dialogs of their
 * own, which it keeps: approval in
 * advance, backdating and whether it counts, with its Allowance. It starts
 * from what the Policy sets, or else what the layer above gives, or else
 * the Type's Family's settings, and says what the layer above gives. A Type
 * the Policy lists can be handed back to the layer above (in the Default,
 * no longer offered); a Country's or a Region's Policy can withdraw one the
 * layer above offers.
 */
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
  /** What the Policy says of it now, if anything. */
  entry: PolicyEntry | undefined;
  /** What the layers above give, and which Policy that comes from. */
  above: Resolved<NamedPolicy> | undefined;
  /** Each Type's name, by its id. */
  typeName: (typeId: string) => string | undefined;
  /** Every Type, which may pause its Accrual. */
  types?: readonly Type[];
  /** When the Policy's stack starts a Leave year, to say how it waits. */
  leaveYear: LeaveYear;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Checks its fields, writing nothing, for a Policy set up in one go. */
  check?: FormCheck<TypeSettings>;
  /**
   * The Policy's Standard day, in minutes, which amounts in another unit
   * are converted at to suggest them.
   */
  standardDay?: number;
  /**
   * The Full-time week the Policy's stack sets, or `null` for the Working
   * week × Standard day, which its pro-rating example is worked against.
   */
  fullTimeWeek?: FullTimeWeek | null;
  /** Whether any Type of the Policy's stack scales up per Leave year. */
  yearsScaleUp?: boolean;
  /** Whether setting it hides what a Region's Policy says of it (ADR 0121). */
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
