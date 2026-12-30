import type {
  CountingEffects,
  SetupEffect,
  SwitchEffects,
} from "./counting-change.ts";
import type { LeaversEffect, LeaversEffects } from "./leavers-effect.ts";
import type { TakenEffect, TakenEffects } from "./taken-effect.ts";
import type {
  YearlyAdditionPreview,
  YearlyChangePreview,
} from "./yearly-additions.ts";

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
      /** For `preview-switch` too, whose Balances change with when leave can be taken. */
      taken?: TakenEffects;
      /** For `preview-setup`, the same of a whole Policy, which writes nothing either. */
      setupSwitching?: SetupEffect;
      /** For `preview-setup` too, whose Entitlements it changes among leavers, by Type. */
      setupLeavers?: LeaversEffect[];
      /** For `preview-setup` too, whose Balances change with when leave can be taken, by Type. */
      setupTaken?: TakenEffect[];
      /**
       * For `preview-leave-year`, which writes nothing, how many Workers'
       * Leave years the change would move.
       */
      moving?: number;
      /**
       * For a preview of a Yearly addition, or of a change to one, which writes
       * nothing, what it comes to: `now` is null where its Type doesn't count
       * for the Worker, and `was` is before a change. `asked` is what the form
       * asked it for.
       */
      yearly?: { asked: string } & (
        { now: YearlyAdditionPreview | null; was?: never } | YearlyChangePreview
      );
    }
  | {
      intent: string;
      errors: Partial<Record<string, string>>;
      values: Record<string, string>;
    };
