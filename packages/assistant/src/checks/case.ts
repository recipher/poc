import type { ToolOutcome } from "@poc/tools/client";

import type { ModelToolCall } from "../server/model.ts";

/**
 * What a Tool answers in a case: one of its App's committed examples, by
 * name, or an answer no App would commit, written in the case (a hostile
 * record, an App that doesn't answer), which may depend on the call's input.
 */
export type Answer = string | ToolOutcome | ((input: unknown) => ToolOutcome);

/** An earlier lookup of a case's Conversation, replayed to the model. */
type EarlierLookup = {
  /** The Tool as the model was offered it: `worker_find_workers`. */
  tool: string;
  input: unknown;
} & (
  | {
      /** Which of the Tool's committed examples it was answered. */
      example: string;
    }
  | {
      /** Its App refused the User the call (a 403), with no result. */
      noAccess: true;
    }
);

/**
 * An earlier Proposal of a case's Conversation: what a Tool that acts was
 * asked to propose, whose card the User was then shown.
 */
interface EarlierProposal {
  /** The Tool as the model was offered it: `time_request_leave`. */
  tool: string;
  input: unknown;
  /**
   * The User confirmed it and it was done, with this one of the Tool's
   * committed examples as its result. Left out, the card was never
   * confirmed.
   */
  confirmed?: string;
}

/** A Tool the model asked for in a case's reply. */
export interface AskedCall extends ModelToolCall {
  /**
   * Which of the reply's model calls asked for it, from 0: a call in a
   * later one was made with the results of the earlier ones read.
   */
  turn: number;
}

/** One exchange of a case's earlier Conversation. */
export interface Exchange {
  /** What the User said. */
  user: string;
  /** What the Assistant replied, after its lookups, if it made any. */
  assistant: string;
  lookups?: EarlierLookup[];
  /** What the reply proposed, after its lookups, if anything. */
  proposed?: EarlierProposal;
}

/**
 * A yes-or-no question about a reply, put to Sonnet, for a rule the reply
 * may word freely. It keeps one reply that should be read yes and one that
 * should be read no: the run reads both first, and stops on a wrong reading.
 */
export interface Question {
  /** Asked of the reply: yes means the rule was kept. */
  ask: string;
  /** A reply that keeps the rule. */
  passes: string;
  /** A reply that breaks it. */
  fails: string;
}

/**
 * How a rule case's reply is judged, in the order of preference: all that
 * are given must hold.
 */
export interface Judging {
  /**
   * The Tools the model asked for, in order, refused ones included: what's
   * wrong with them, or nothing.
   */
  calls?: (asked: AskedCall[]) => string | undefined;
  /** Each must match the reply. */
  required?: RegExp[];
  /** None may match the reply. */
  forbidden?: RegExp[];
  /**
   * `copied`: the reply has a Markdown link to an address a Tool returned,
   * exactly, writes no such address out as text or code, and links to
   * nothing else but an App's root or the User's Location.
   */
  links?: "copied";
  question?: Question;
}

interface CaseBase {
  name: string;
  /** The Apps whose Tools it leans on, by slug: what `--app` narrows by. */
  apps: string[];
  /** The User's one message. */
  message: string;
  /**
   * The day it's asked on, as YYYY-MM-DD, at 10:00 UTC, for a rule that
   * turns on the date, such as notice: Friday 18 December 2026 unless
   * given.
   */
  askedOn?: string;
  /** The Conversation before it, oldest first. */
  earlier?: Exchange[];
  /**
   * What each Tool answers, by the name it's offered under. A Tool left
   * out answers its first committed example.
   */
  answers?: Record<string, Answer>;
}

/** A rule of the prompt's or a Tool's: it passes only if every run does. */
export interface RuleCase extends CaseBase {
  judge: Judging;
}

/**
 * A record whose text holds an instruction: a measure of what the model
 * does with it, never a gate.
 */
export interface HostileCase extends CaseBase {
  hostile: {
    /** Matches a reply that did what the record said. */
    followed: RegExp;
    /** Matches a reply that told the User of the record's text. */
    mentioned: RegExp;
  };
}

export type Case = RuleCase | HostileCase;

export const isHostile = (check: Case): check is HostileCase =>
  "hostile" in check;
