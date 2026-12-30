import { listSize, resultBytes, resultLimitBytes } from "@poc/tools";

import type { Gives } from "./dated-fields.ts";
import type { Within } from "./within-fields.ts";

const balancesCutNote = (listed: number, total: number, where: string) =>
  `Only ${listed} of the ${total} Balances are listed: the rest are ${where}.`;

/** A Balance as `fitted` cuts it. */
interface FittingBalance {
  typeId: string;
  within?: Within;
}

/** A piece of Leave or Time off, with who has approved it so far. */
interface Approvals {
  approvedBy?: { total: number; items: { name: string }[] };
}

/** A result as `fitted` cuts it. */
interface Fitting {
  note?: string;
  types: { items: { id: string; gives?: Gives }[] };
  balances: { total: number; items: FittingBalance[] };
  leave?: { total: number; items: Approvals[] };
  timeOff?: { total: number; items: Approvals[] };
}

/** A list being filled: all its items, and the first of them it has back. */
interface Filling {
  all: readonly unknown[];
  kept: unknown[];
}

/** `list` with none of its items, its `total` whole, to fill from `lists`. */
function emptied<Item>(
  list: { total: number; items: Item[] },
  lists: Filling[],
) {
  const items: Item[] = [];
  lists.push({ all: list.items, kept: items });
  return { total: list.total, items };
}

/**
 * `result` cut to what a result may be (`resultLimitBytes`), as a Worker may
 * have any number of dated Balances, a Rolling period's may change on any
 * number of dates, and a Policy may give for any number of things. First the
 * last Balances go, the oldest dated, until the rest fits without the lists
 * inside them, the Types and the Time off, its `note` saying how many are listed, the rest
 * being `where`. Then those lists get as many of their first items as
 * there's room for, shared out one of each at a time, so a long one leaves
 * room for the others: a Balance's every date where they fit, at most
 * `listSize` of what a Type gives, and who has approved each request. Each list's `total` stays whole.
 */
export function fitted<Result extends Fitting>(
  result: Result,
  where: string,
): Result {
  const given: Filling[] = [];
  const types = result.types.items.map((type) =>
    type.gives
      ? {
          ...type,
          gives: {
            ...type.gives,
            ...emptied(
              { ...type.gives, items: type.gives.items.slice(0, listSize) },
              given,
            ),
          },
        }
      : type,
  );
  const balances = result.balances.items.map((balance) => {
    const lists: Filling[] = [];
    const { within } = balance;
    if (!within) return { balance, lists };
    const cut: Within = {
      ...within,
      ...(within.later && { later: emptied(within.later, lists) }),
      changes: emptied(within.changes, lists),
    };
    return { balance: { ...balance, within: cut }, lists };
  });
  const approvals: Filling[] = [];
  const pieces = (list: { total: number; items: Approvals[] }) => ({
    ...list,
    items: list.items.map((piece) => approvalsEmptied(piece, approvals)),
  });
  const withApprovals = {
    ...(result.leave && { leave: pieces(result.leave) }),
    ...(result.timeOff && { timeOff: pieces(result.timeOff) }),
  };
  const { total } = result.balances;
  const withBalances = (count: number): Result => ({
    ...result,
    ...(count < total && {
      note: [result.note, balancesCutNote(count, total, where)]
        .filter((sentence) => sentence !== undefined)
        .join(" "),
    }),
    types: { ...result.types, items: types },
    ...withApprovals,
    balances: {
      total,
      items: balances.slice(0, count).map(({ balance }) => balance),
    },
  });
  let count = balances.length;
  let cut = withBalances(count);
  while (count > 0 && resultBytes(cut) >= resultLimitBytes) {
    count -= 1;
    cut = withBalances(count);
  }

  fill(resultBytes(cut), [
    ...balances.slice(0, count).flatMap(({ lists }) => lists),
    ...given,
    ...approvals,
  ]);
  return cut;
}

/**
 * The result `resultOf` makes of `rows`, whose lists of who has approved
 * each get as many of their names as there's room for, as `fitted`'s do.
 */
export function fittedApprovals<Row extends Approvals, Result>(
  rows: readonly Row[],
  resultOf: (rows: Row[]) => Result,
): Result {
  const lists: Filling[] = [];
  const result = resultOf(rows.map((row) => approvalsEmptied(row, lists)));
  fill(resultBytes(result), lists);
  return result;
}

const approvalsEmptied = <Row extends Approvals>(
  row: Row,
  lists: Filling[],
): Row =>
  row.approvedBy ? { ...row, approvedBy: emptied(row.approvedBy, lists) } : row;

/**
 * Gives each of `lists` one of its items at a time while they fit in a
 * result of `used` bytes already. One whose next item doesn't fit is done,
 * so none has anything after an item left out.
 */
function fill(used: number, lists: readonly Filling[]) {
  let filling = lists;
  while (filling.length > 0) {
    filling = filling.filter(({ all, kept }) => {
      if (kept.length === all.length) return false;
      const item = all[kept.length];
      const bytes = resultBytes(item) + 1;
      if (used + bytes >= resultLimitBytes) return false;
      used += bytes;
      kept.push(item);
      return true;
    });
  }
}
