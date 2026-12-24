/**
 * Opening what a Worker's leave is for, an Occasion (ADR 0103), on My time
 * off and their page in Team (`?for=<id>`), and who may change it there.
 * Client-safe.
 */
import type { OccasionReader } from "./occasion-figures";
import {
  mayEditOccasion,
  type OccasionRole,
  type OccasionShown,
} from "./occasions";
import type { OfferedType } from "./time-off-forms";

/**
 * Who is changing a Worker's Occasions, and what the form needs to say what
 * a change does: the User's `role` (none when they may not), whether the
 * Worker is `archived`, the Types their Policy offers today, every Type's
 * name by id, and what of the Worker the figures are read by.
 */
export interface OccasionEditing {
  role: OccasionRole | undefined;
  archived: boolean;
  offered: readonly OfferedType[];
  typeNames: Record<string, string>;
  worker: OccasionReader;
}

/** Whether the User may change `occasion` now, as the write asks again. */
export const mayChange = (
  occasion: Pick<OccasionShown, "approved" | "typeId">,
  { role, archived, offered }: OccasionEditing,
) =>
  mayEditOccasion(occasion, {
    role,
    archived,
    needsApproval:
      offered.find(({ id }) => id === occasion.typeId)?.approval ?? true,
  });
