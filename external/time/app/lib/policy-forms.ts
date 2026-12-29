import type {
  CountingEffects,
  SetupEffect,
  SwitchEffects,
} from "./counting-change.ts";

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
      /** For `preview-type`, which writes nothing, what the change would do. */
      effects?: CountingEffects;
      /** For `preview-switch`, which writes nothing, what it would count again. */
      switching?: SwitchEffects;
      /** For `preview-setup`, the same of a whole Policy, which writes nothing either. */
      setupSwitching?: SetupEffect;
      /**
       * For `preview-leave-year`, which writes nothing, how many Workers'
       * Leave years the change would move.
       */
      moving?: number;
    }
  | {
      intent: string;
      errors: Partial<Record<string, string>>;
      values: Record<string, string>;
    };
