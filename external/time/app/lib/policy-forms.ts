/**
 * What the Policy page's action answers each of its forms: saved, or
 * refused, with each wrong field's error (`form` for one that belongs to
 * no field) and what was typed. Client-safe.
 */
export type PolicyFormResult =
  | { intent: string; ok: true }
  | {
      intent: string;
      errors: Partial<Record<string, string>>;
      values: Record<string, string>;
    };
