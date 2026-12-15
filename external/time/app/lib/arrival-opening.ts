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

/**
 * Opens the Arrival with an id in `?arrival=`, closing any Time off
 * opened, or closes it with none.
 */
export function useOpenArrival() {
  const [, setSearchParams] = useSearchParams();
  return useCallback(
    (id: string | undefined) =>
      setSearchParams(
        (params) => {
          if (id) {
            params.set("arrival", id);
            params.delete("timeoff");
          } else {
            params.delete("arrival");
          }
          return params;
        },
        { preventScrollReset: true },
      ),
    [setSearchParams],
  );
}

/**
 * How opened Time off opens the shown Arrival with `arrivalId` it's for:
 * "Edit arrival" where the User may, otherwise to see its History. None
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
      ? "Edit arrival"
      : "Arrival history",
    onOpen: () => onOpen(arrival.id),
  };
}
