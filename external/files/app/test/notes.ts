import { screen, within } from "@testing-library/react";

/**
 * The one note in a record's page. The strip about real files, above every page,
 * is another.
 */
export const noteNow = (hidden = false) =>
  within(screen.getByRole("article", { hidden })).getByRole("note", { hidden });

export const findNote = async () =>
  within(await screen.findByRole("article")).findByRole("note");
