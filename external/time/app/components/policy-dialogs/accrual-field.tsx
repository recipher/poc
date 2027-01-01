import { FormField } from "@poc/ui/components/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";

import type { FieldOf } from "./dialog-parts";

export function AccrualField({
  field,
  above,
  accrual,
  onAccrual,
  sent,
}: {
  field: FieldOf;
  above: string | undefined;
  accrual: string;
  onAccrual: (accrual: string) => void;
  sent: boolean;
}) {
  return (
    <FormField
      {...field("accrual")}
      label="Accrual"
      hint="Earn the Allowance upfront or at the end of each month. Changes apply to the whole open Leave year."
    >
      {(control) => (
        <>
          {sent && <input type="hidden" name="accrual" value={accrual} />}
          <Select value={accrual} onValueChange={onAccrual}>
            <SelectTrigger {...control}>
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
