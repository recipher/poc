import { listSize, resultBytes, resultLimitBytes } from "@poc/tools";

import type { Gives } from "./dated-fields.ts";
import type { Within } from "./within-fields.ts";

/** The `note` sentence of a result that lists `listed` of `total` Balances. */
const balancesCutNote = (listed: number, total: number, where: string) =>
  `Only ${listed} of the ${total} Balances are listed: the rest are in ${where}.`;

/** A Balance as `fitted` cuts it. */
interface FittingBalance {
  typeId: string;
  within?: Within;
}

/** A result as `fitted` cuts it. */
interface Fitting {
  note?: string;
  types: { items: { id: string; gives?: Gives }[] };
  balances: { total: number; items: FittingBalance[] };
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
 * inside them and the Types, its `note` saying how many are listed, the rest
 * being in `where`. Then those lists get as many of their first items as
 * there's room for, shared out one of each at a time, so a long one leaves
 * room for the others: a Balance's every date where they fit, and at most
 * `listSize` of what a Type gives. Each list's `total` stays whole.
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
  const { total } = result.balances;
  const withBalances = (count: number): Result => ({
    ...result,
    ...(count < total && {
      note: [result.note, balancesCutNote(count, total, where)]
        .filter((sentence) => sentence !== undefined)
        .join(" "),
    }),
    types: { ...result.types, items: types },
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

  let used = resultBytes(cut);
  // Each list still being filled: one whose next item doesn't fit is done,
  // so none has anything after an item left out.
  let filling = [
    ...balances.slice(0, count).flatMap(({ lists }) => lists),
    ...given,
  ];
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
  return cut;
}
