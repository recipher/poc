import { FormField } from "@poc/ui/components/form-field";
import { FormSection } from "@poc/ui/components/form-section";
import { Input } from "@poc/ui/components/input";

function Address() {
  return (
    <FormSection title="Address">
      <FormField name="street" id="street" label="Street">
        {(control) => <Input {...control} defaultValue="12 Harbour Road" />}
      </FormField>
      <FormField name="city" id="city" label="City">
        {(control) => <Input {...control} defaultValue="Leeds" />}
      </FormField>
      <FormField
        name="postcode"
        id="postcode"
        label="Postcode"
        error="Enter a postcode"
      >
        {(control) => <Input {...control} />}
      </FormField>
    </FormSection>
  );
}

export function TwoColumns() {
  return (
    <div className="max-w-xl">
      <Address />
    </div>
  );
}

export function OnAPhone() {
  return <Address />;
}
