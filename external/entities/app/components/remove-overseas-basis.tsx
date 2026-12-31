import { Remove } from "./remove";

export function RemoveOverseasBasis({ name }: { name: string }) {
  return (
    <Remove
      button="Remove Overseas basis"
      title="Remove the Overseas basis?"
      value={name}
      className="self-start"
      field="payrollProviderName"
      intent="remove-basis"
      consequence={`Files can’t be sent to ${name}, and its members can’t download what they were sent, until another is recorded.`}
    />
  );
}
