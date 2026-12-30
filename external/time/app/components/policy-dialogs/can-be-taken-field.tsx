import { FormField } from "@poc/ui/components/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";

import {
  type CanBeTaken,
  canBeTakenChoices,
  sentenceCase,
} from "../../lib/policies";

const choiceText = (canBeTaken: CanBeTaken) =>
  canBeTaken === "nextYear" ? "from the next Leave year" : "as it’s earned";

const hints: Record<CanBeTaken, string> = {
  asEarned:
    "What’s earned counts in the Balance of the Leave year it’s earned in.",
  nextYear:
    "What’s earned is carried over to the next Leave year, and can be used from its first day. It needs a Carry-over with no limit, lasting at least 12 months.",
};

/** `inherit`, or what the Policy itself sets. */
export type CanBeTakenChoice = CanBeTaken | "inherit";

/**
 * When leave earned by Accrual can be taken (ADR 0125): offered only while it's
 * earned monthly, and otherwise sent as it was, so going back keeps it.
 */
export function CanBeTakenField({
  id,
  isDefault,
  own,
  above,
  monthly,
  chosen,
  onChosen,
  error,
}: {
  id: string;
  isDefault: boolean;
  own: CanBeTaken | null | undefined;
  above: CanBeTaken | null | undefined;
  monthly: boolean;
  chosen: CanBeTakenChoice;
  onChosen: (chosen: CanBeTakenChoice) => void;
  error: string | undefined;
}) {
  const inherited = above ?? "asEarned";
  // The Default Policy's goes unsaid where it's as it's earned, as nothing
  // above it says.
  const sent =
    chosen !== "inherit" &&
    !(isDefault && chosen === "asEarned" && own == null) ? (
      <input type="hidden" name="canBeTaken" value={chosen} />
    ) : null;
  if (!monthly) return sent;
  return (
    <FormField
      name="canBeTaken"
      id={id}
      label="Can be taken"
      hint={hints[chosen === "inherit" ? inherited : chosen]}
      error={error}
    >
      {(control) => (
        <>
          {sent}
          <Select
            value={chosen}
            onValueChange={(value) => onChosen(value as CanBeTakenChoice)}
          >
            <SelectTrigger
              id={control.id}
              aria-describedby={control["aria-describedby"]}
              aria-invalid={control["aria-invalid"]}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {!isDefault && (
                <SelectItem value="inherit">
                  As above ({choiceText(inherited)})
                </SelectItem>
              )}
              {canBeTakenChoices.map((choice) => (
                <SelectItem key={choice} value={choice}>
                  {sentenceCase(choiceText(choice))}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </>
      )}
    </FormField>
  );
}
