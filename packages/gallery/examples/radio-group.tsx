import { FormField } from "@poc/ui/components/form-field";
import { RadioGroup, RadioGroupItem } from "@poc/ui/components/radio-group";

const options = (
  <>
    <RadioGroupItem value="weekly">Weekly</RadioGroupItem>
    <RadioGroupItem value="fortnightly">Fortnightly</RadioGroupItem>
    <RadioGroupItem value="monthly">Monthly</RadioGroupItem>
  </>
);

export function Chosen() {
  return (
    <RadioGroup aria-label="Pay frequency" defaultValue="monthly">
      {options}
    </RadioGroup>
  );
}

export function NothingChosen() {
  return <RadioGroup aria-label="Pay frequency">{options}</RadioGroup>;
}

export function SideBySide() {
  return (
    <RadioGroup
      aria-label="Pay frequency"
      defaultValue="weekly"
      className="flex-row flex-wrap"
    >
      {options}
    </RadioGroup>
  );
}

export function Hints() {
  return (
    <RadioGroup
      aria-label="Start from"
      defaultValue="copy"
      className="max-w-80"
    >
      <RadioGroupItem value="nothing" hint="Every setting starts empty">
        Nothing
      </RadioGroupItem>
      <RadioGroupItem
        value="copy"
        hint="Takes every setting as it is today, and leaves the original alone if you change the copy"
      >
        A copy of Annual leave, United Kingdom, for everyone who joined before 6
        April 2025
      </RadioGroupItem>
    </RadioGroup>
  );
}

export function InAField() {
  return (
    <FormField
      name="frequency"
      id="pay-frequency"
      group
      label="Pay frequency"
      hint="You can change this later"
    >
      {(control) => (
        <RadioGroup {...control} name="frequency" defaultValue="monthly">
          {options}
        </RadioGroup>
      )}
    </FormField>
  );
}

export function Invalid() {
  return (
    <FormField
      name="frequency"
      id="pay-frequency"
      group
      label="Pay frequency"
      error="Choose a pay frequency"
    >
      {(control) => (
        <RadioGroup {...control} name="frequency" required>
          {options}
        </RadioGroup>
      )}
    </FormField>
  );
}

export function Disabled() {
  return (
    <RadioGroup aria-label="Pay frequency" defaultValue="monthly" disabled>
      {options}
    </RadioGroup>
  );
}

export function OneDisabled() {
  return (
    <RadioGroup aria-label="Pay frequency" defaultValue="weekly">
      <RadioGroupItem value="weekly">Weekly</RadioGroupItem>
      <RadioGroupItem value="monthly" disabled hint="Needs a Payroll Provider">
        Monthly
      </RadioGroupItem>
    </RadioGroup>
  );
}

export function Focused() {
  return (
    <RadioGroup aria-label="Pay frequency" defaultValue="weekly">
      <RadioGroupItem value="weekly" autoFocus>
        Weekly
      </RadioGroupItem>
      <RadioGroupItem value="monthly">Monthly</RadioGroupItem>
    </RadioGroup>
  );
}
