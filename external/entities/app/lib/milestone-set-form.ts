import { submittedMilestones } from "./milestone-set-checks";
import {
  isMilestoneRole,
  noParties,
  type Milestone,
  type MilestoneRole,
  type MilestoneSide,
  type Parties,
} from "./milestone-sets";

/**
 * One Milestone as the Milestone set form holds it, while it's edited: its
 * fields as typed, and a `key` of its own that follows it as it moves, so
 * its controls, their names and their errors move with it. The form's
 * Milestones are an array of these, the Pay date among them, in order.
 */
export interface MilestoneRow extends Parties {
  key: string;
  name: string;
  side: MilestoneSide;
  days: string;
  role: MilestoneRole | "";
}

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

const payDateIn = (rows: readonly MilestoneRow[]) =>
  rows.findIndex(({ side }) => side === "pay-date");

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

export const moveUp = (rows: readonly MilestoneRow[], index: number) =>
  moveMilestone(rows, index, index - 1);

export const moveDown = (rows: readonly MilestoneRow[], index: number) =>
  moveMilestone(rows, index, index + 1);

function newKey(rows: readonly MilestoneRow[]) {
  const taken = rows.map(({ key }) => Number(key)).filter(Number.isInteger);
  return String(Math.max(-1, ...taken) + 1);
}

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
    ...noParties(),
  };
  const at = side === "before" ? payDateIn(rows) : rows.length;
  return [...rows.slice(0, at), added, ...rows.slice(at)];
}

export function removeMilestone(
  rows: readonly MilestoneRow[],
  index: number,
): MilestoneRow[] {
  if (rows[index]?.side === "pay-date") return rows as MilestoneRow[];
  return rows.filter((_, each) => each !== index);
}

export function changeMilestone(
  rows: readonly MilestoneRow[],
  index: number,
  changes: Partial<Omit<MilestoneRow, "key" | "side">>,
): MilestoneRow[] {
  return rows.map((row, each) =>
    each === index ? { ...row, ...changes } : row,
  );
}
