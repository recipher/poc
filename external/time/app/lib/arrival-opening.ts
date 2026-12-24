/**
 * Opening a Worker's Arrival on My time off and their page in Team
 * (`?arrival=<id>`), and who may edit it there. Client-safe.
 */
import { useCallback } from "react";
import { useSearchParams } from "react-router";

import {
  type ArrivalRole,
  type ArrivalShown,
  mayEditArrival,
} from "./arrivals";
import type { WorkingCalendar } from "./working-days";

/**
 * Who is editing a Worker's Arrivals, and what the forms need to say
 * what an edit does: the User's `role` (none when they may not), whether
 * the Worker is `archived`, each Type's name by id, the Worker's Working
 * days and today.
 */
export interface ArrivalEditing {
  role: ArrivalRole | undefined;
  archived: boolean;
  typeNames: Record<string, string>;
  calendar: WorkingCalendar;
  today: string;
}

/** What a Worker's page opens by address, one at a time. */
const openings = ["timeoff", "arrival", "for"] as const;

/**
 * Opens the Arrival with an id in `?arrival=`, or, as `for`, what leave is
 * for in `?for=`, closing any Time off or other opened, or closes it with
 * none.
 */
export function useOpening(name: "arrival" | "for") {
  const [, setSearchParams] = useSearchParams();
  return useCallback(
    (id: string | undefined) =>
      setSearchParams(
        (params) => {
          for (const other of id ? openings : [name]) params.delete(other);
          if (id) params.set(name, id);
          return params;
        },
        { preventScrollReset: true },
      ),
    [setSearchParams, name],
  );
}

/**
 * How opened Time off opens the shown Arrival with `arrivalId` it's for:
 * "Edit Arrival" where the User may, otherwise to see its History. None
 * for Time off for no Arrival, or one not shown.
 */
export function openingArrival(
  arrivals: readonly ArrivalShown[],
  arrivalId: string | null | undefined,
  editing: ArrivalEditing,
  onOpen: (id: string) => void,
) {
  const arrival = arrivals.find(({ id }) => id === arrivalId);
  if (!arrival?.shown) return undefined;
  return {
    label: mayEditArrival(arrival, editing.role, editing.archived)
      ? "Edit Arrival"
      : "Arrival history",
    onOpen: () => onOpen(arrival.id),
  };
}
