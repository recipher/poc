import { Remove } from "./remove";

/**
 * Removes the Overseas basis of the Payroll provider called `name`, once
 * the Administrator confirms in a dialog that says what follows (ADR 0118),
 * posting `intent=remove-basis` to the page's action.
 */
export function RemoveOverseasBasis({ name }: { name: string }) {
  return (
    <Remove
      button="Remove overseas basis"
      title="Remove the overseas basis?"
      value={name}
      className="self-start"
      field="payrollProviderName"
      intent="remove-basis"
      consequence={`Files can’t be sent to ${name}, and its members can’t download what they were sent, until another is recorded.`}
    />
  );
}
