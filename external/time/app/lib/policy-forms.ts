import type {
  CountingEffects,
  SetupEffect,
  SwitchEffects,
} from "./counting-change.ts";
import type { LeaversEffect, LeaversEffects } from "./leavers-effect.ts";
import type { YearlyAdditionPreview } from "./yearly-additions.ts";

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
      /** For `preview-switch` too, whose Entitlements it changes among leavers. */
      leavers?: LeaversEffects;
      /** For `preview-setup`, the same of a whole Policy, which writes nothing either. */
      setupSwitching?: SetupEffect;
      /** For `preview-setup` too, whose Entitlements it changes among leavers, by Type. */
      setupLeavers?: LeaversEffect[];
      /**
       * For `preview-leave-year`, which writes nothing, how many Workers'
       * Leave years the change would move.
       */
      moving?: number;
      /** For `preview-yearly-addition`, which writes nothing, what the one typed comes to. */
      yearly?: YearlyAdditionPreview & {
        amount: number;
        firstYear: string;
        lastYear: string;
      };
    }
  | {
      intent: string;
      errors: Partial<Record<string, string>>;
      values: Record<string, string>;
    };
