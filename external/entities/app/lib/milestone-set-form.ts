import { submittedMilestones } from "./milestone-set-checks";
import {
  isMilestoneRole,
  type Milestone,
  type MilestoneRole,
  type MilestoneSide,
} from "./milestone-sets";

/**
 * One Milestone as the Milestone set form holds it, while it's edited: its
 * fields as typed, and a `key` of its own that follows it as it moves, so
 * its controls, their names and their errors move with it. The form's
 * Milestones are an array of these, the Pay date among them, in order.
 */
export interface MilestoneRow {
  key: string;
  name: string;
  side: MilestoneSide;
  /** Its gap, in days, as typed. */
  days: string;
  /** Its Milestone role, or `""` for none. */
  role: MilestoneRole | "";
  legalEntity: boolean;
  account: boolean;
  payrollProvider: boolean;
}

/** The form's rows for a version's Milestones, keyed by position. */
export function rowsOfMilestones(milestones: readonly Milestone[]) {
  return milestones.map(
    ({ days, role, ...milestone }, index): MilestoneRow => ({
      ...milestone,
      key: String(index),
      days: String(days),
      role: role ?? "",
    }),
  );
}

/**
 * The form's rows as a submission that didn't validate sent them, keeping
 * their keys, so the server's errors show at their rows.
 */
export function rowsOfValues(values: Record<string, string>) {
  return submittedMilestones(values).map(
    ({ key, side, name, days, role, ...parties }): MilestoneRow => ({
      key,
      side: side === "pay-date" || side === "after" ? side : "before",
      name: name ?? "",
      days: days ?? "",
      role: isMilestoneRole(role) ? role : "",
      ...parties,
    }),
  );
}

/** Where the Pay date is in `rows`. */
const payDateIn = (rows: readonly MilestoneRow[]) =>
  rows.findIndex(({ side }) => side === "pay-date");

/**
 * Moves the Milestone at `from` to `to`, as Move up, Move down and
 * dragging do. Each Milestone then takes the side of the Pay date it's on:
 * one moved across it changes side, keeping its gap, which is still
 * counted toward the Pay date (ADR 0051). The Pay date itself never moves,
 * and a move past either end does nothing: either gives back `rows`.
 */
export function moveMilestone(
  rows: readonly MilestoneRow[],
  from: number,
  to: number,
): MilestoneRow[] {
  const moving = rows[from];
  if (
    !moving ||
    moving.side === "pay-date" ||
    to < 0 ||
    to >= rows.length ||
    to === from
  ) {
    return rows as MilestoneRow[];
  }
  const moved = rows.filter((_, index) => index !== from);
  moved.splice(to, 0, moving);
  const payDate = payDateIn(moved);
  return moved.map((row, index) => {
    if (row.side === "pay-date") return row;
    const side = index < payDate ? "before" : "after";
    return row.side === side ? row : { ...row, side };
  });
}

/**
 * Drops the Milestone keyed `key` in the place of the row keyed `on`, as
 * dragging does: the one reorder Move up and Move down make
 * (`moveMilestone`), found by the rows' keys, which dragging knows them
 * by. A drop on the Pay date takes it across, to the Pay date's other
 * side; a drop on itself, on nothing or on a key no row has does nothing.
 */
export function dropMilestone(
  rows: readonly MilestoneRow[],
  key: string,
  on: string | undefined,
): MilestoneRow[] {
  const from = rows.findIndex((row) => row.key === key);
  const to = rows.findIndex((row) => row.key === on);
  if (from < 0 || to < 0) return rows as MilestoneRow[];
  return moveMilestone(rows, from, to);
}

/** Moves the Milestone at `index` up one, across the Pay date included. */
export const moveUp = (rows: readonly MilestoneRow[], index: number) =>
  moveMilestone(rows, index, index - 1);

/** Moves the Milestone at `index` down one, across the Pay date included. */
export const moveDown = (rows: readonly MilestoneRow[], index: number) =>
  moveMilestone(rows, index, index + 1);

/**
 * Puts the Milestone at `index` on `side` of the Pay date, next to it if
 * that moves it across, as its Side field does.
 */
export function setSide(
  rows: readonly MilestoneRow[],
  index: number,
  side: "before" | "after",
) {
  const row = rows[index];
  if (!row || row.side === side || row.side === "pay-date") {
    return rows as MilestoneRow[];
  }
  const payDate = payDateIn(rows);
  // Either way, the place the Pay date is now puts it next to it.
  return moveMilestone(rows, index, payDate);
}

/** A key no row in `rows` has. */
function newKey(rows: readonly MilestoneRow[]) {
  const taken = rows.map(({ key }) => Number(key)).filter(Number.isInteger);
  return String(Math.max(-1, ...taken) + 1);
}

/**
 * Adds a blank Milestone on `side`: before the Pay date, next to it, or
 * after it, last, as the Add milestone below each side does.
 */
export function addMilestone(
  rows: readonly MilestoneRow[],
  side: "before" | "after",
): MilestoneRow[] {
  const added: MilestoneRow = {
    key: newKey(rows),
    name: "",
    side,
    days: "",
    role: "",
    legalEntity: false,
    account: false,
    payrollProvider: false,
  };
  const at = side === "before" ? payDateIn(rows) : rows.length;
  return [...rows.slice(0, at), added, ...rows.slice(at)];
}

/** Removes the Milestone at `index`: any but the Pay date. */
export function removeMilestone(
  rows: readonly MilestoneRow[],
  index: number,
): MilestoneRow[] {
  if (rows[index]?.side === "pay-date") return rows as MilestoneRow[];
  return rows.filter((_, each) => each !== index);
}

/** Changes the Milestone at `index`'s fields to `changes`. */
export function changeMilestone(
  rows: readonly MilestoneRow[],
  index: number,
  changes: Partial<Omit<MilestoneRow, "key" | "side">>,
): MilestoneRow[] {
  return rows.map((row, each) =>
    each === index ? { ...row, ...changes } : row,
  );
}
