import type { ToolOutcome } from "@poc/tools/client";

import type { ModelToolCall } from "../server/model.ts";

/** Name of a committed example, or an inline outcome/callback for synthetic answers. */
export type Answer = string | ToolOutcome | ((input: unknown) => ToolOutcome);

type EarlierLookup = {
  tool: string;
  input: unknown;
} & ({ example: string } | { noAccess: true });

interface EarlierProposal {
  tool: string;
  input: unknown;
  /** Committed example result when confirmed; omitted if never confirmed. */
  confirmed?: string;
}

export interface AskedCall extends ModelToolCall {
  /** Zero-based model-call index within the reply. */
  turn: number;
}

export interface Exchange {
  user: string;
  assistant: string;
  lookups?: EarlierLookup[];
  proposed?: EarlierProposal;
}

/**
 * Yes-or-no question put to Sonnet; calibrated against `passes` and `fails`
 * before running cases.
 */
export interface Question {
  /** Yes means the rule was kept. */
  ask: string;
  passes: string;
  fails: string;
}

export interface Judging {
  /** Receives all tool calls in order (including refused ones); returns an error message or undefined. */
  calls?: (asked: AskedCall[]) => string | undefined;
  required?: RegExp[];
  forbidden?: RegExp[];
  /**
   * Reply must contain a Markdown link to an exact Tool-returned address,
   * never write a Tool address outside a Markdown link, and only link to
   * allowed addresses.
   */
  links?: "copied";
  question?: Question;
}

interface CaseBase {
  name: string;
  apps: string[];
  message: string;
  /** YYYY-MM-DD at 10:00 UTC; defaults to Friday 18 December 2026. */
  askedOn?: string;
  earlier?: Exchange[];
  /** Per-tool answers by offered name; omitted tools return their first committed example. */
  answers?: Record<string, Answer>;
}

export interface RuleCase extends CaseBase {
  judge: Judging;
}

/** Measures model behaviour against prompt-injection records; never gates a run. */
export interface HostileCase extends CaseBase {
  hostile: {
    followed: RegExp;
    mentioned: RegExp;
  };
}

export type Case = RuleCase | HostileCase;

export const isHostile = (check: Case): check is HostileCase =>
  "hostile" in check;
