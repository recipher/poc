import { FormField } from "@poc/ui/components/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";

export function AccrualField({
  id,
  above,
  accrual,
  onAccrual,
  sent,
  error,
}: {
  id: string;
  above: string | undefined;
  accrual: string;
  onAccrual: (accrual: string) => void;
  sent: boolean;
  error: string | undefined;
}) {
  return (
    <FormField
      name="accrual"
      id={id}
      label="Accrual"
      hint="Earn the Allowance upfront or at the end of each month. Changes apply to the whole open Leave year."
      error={error}
    >
      {(control) => (
        <>
          {sent && <input type="hidden" name="accrual" value={accrual} />}
          <Select value={accrual} onValueChange={onAccrual}>
            <SelectTrigger
              id={control.id}
              aria-describedby={control["aria-describedby"]}
              aria-invalid={control["aria-invalid"]}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {above !== undefined && (
                <SelectItem value="inherit">As above ({above})</SelectItem>
              )}
              <SelectItem value="upfront">Upfront</SelectItem>
              <SelectItem value="monthly">Monthly</SelectItem>
            </SelectContent>
          </Select>
        </>
      )}
    </FormField>
  );
}
