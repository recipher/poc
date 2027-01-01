import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";

export function States() {
  return (
    <div className="flex w-80 flex-col gap-4">
      <FormField
        name="name"
        id="worker-name"
        label="Name"
        hint="As on their passport"
      >
        {(control) => <Input {...control} defaultValue="Kenji Tanaka" />}
      </FormField>
      <FormField
        name="email"
        id="worker-email"
        label="Email"
        error="Enter an email address, such as kenji@example.com"
      >
        {(control) => <Input {...control} defaultValue="kenji" />}
      </FormField>
    </div>
  );
}
