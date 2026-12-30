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

export interface OccasionEditing {
  role: OccasionRole | undefined;
  archived: boolean;
  offered: readonly OfferedType[];
  typeNames: Record<string, string>;
  worker: OccasionReader;
}

export const mayChange = (
  occasion: Pick<OccasionShown, "passedAStep" | "typeId">,
  { role, archived, offered }: OccasionEditing,
) =>
  mayEditOccasion(occasion, {
    role,
    archived,
    needsApproval:
      offered.find(({ id }) => id === occasion.typeId)?.approval ?? true,
  });
