import { waitFor } from "@testing-library/react";

/**
 * Waits for the open dialog to close, as it does once what it asked for is
 * saved. For before finding by role what a save changes on a page with a
 * year's calendar: `findByRole` reads the whole page each time it looks, so
 * on a slow machine it holds up the save it waits for.
 */
export const dialogClosed = () =>
  waitFor(() => {
    if (document.querySelector("[role=dialog]"))
      throw new Error("The dialog is still open");
  });

/**
 * Waits for a dialog to open, as one the address opens does once the page
 * has loaded: before finding it by role, for the reason `dialogClosed` gives.
 */
export const dialogOpened = () =>
  waitFor(() => {
    if (!document.querySelector("[role=dialog]"))
      throw new Error("No dialog is open");
  });
