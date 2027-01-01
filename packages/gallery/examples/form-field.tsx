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

/** Two lines of a list, each of two inputs, the second wrong. */
export function LinesOfAList() {
  const line = (years: number, days: number, error?: string) => (
    <FormField
      key={years}
      name={`step-${years}`}
      id={`step-${years}`}
      group
      label={`From ${years} years`}
      hiddenLabel
      {...(error && { error })}
    >
      {({ "aria-labelledby": label, ...control }) => (
        <div
          role="group"
          aria-labelledby={label}
          className="flex items-center gap-2 text-sm"
        >
          From
          <Input
            {...control}
            aria-label="Years"
            className="w-16"
            defaultValue={years}
          />
          years
          <Input
            {...control}
            id={`step-${years}-days`}
            aria-label="Days"
            className="w-16"
            defaultValue={days}
          />
          days
        </div>
      )}
    </FormField>
  );
  return (
    <div className="flex w-80 flex-col gap-2">
      {line(2, 26)}
      {line(5, 24, "Give more than the 26 days before it")}
    </div>
  );
}
