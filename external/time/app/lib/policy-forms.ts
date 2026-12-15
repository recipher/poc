/**
 * What the Policy page's action answers each of its forms: saved, or
 * refused, with each wrong field's error (`form` for one that belongs to
 * no field) and what was typed. Client-safe.
 */
export type PolicyFormResult =
  | {
      intent: string;
      ok: true;
      /**
       * For a `check-…` intent, which writes nothing, what the form's
       * fields come to, as the setter they check would take it.
       */
      checked?: unknown;
    }
  | {
      intent: string;
      errors: Partial<Record<string, string>>;
      values: Record<string, string>;
    };
