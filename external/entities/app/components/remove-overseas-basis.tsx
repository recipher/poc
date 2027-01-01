import { Remove } from "./remove";

export function RemoveOverseasBasis({ name }: { name: string }) {
  return (
    <Remove
      button="Remove Overseas basis"
      record="the Overseas basis"
      field="payrollProviderName"
      value={name}
      intent="remove-basis"
      className="self-start"
      text={`Files can’t be sent to ${name}, and its members can’t download what they were sent, until you record one again.`}
    />
  );
}
