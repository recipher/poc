import type { SubmissionMessages } from "@poc/ui/react-router";

import type { MistakeRequest } from "./mistakes";

/** Never a title, a message or a file's name: a toast shows on a shared screen. */
const toast = (
  saved: string,
  todo: string,
  failedIn?: "dialog",
): SubmissionMessages => ({
  saved,
  failed: `Couldn’t ${todo}: something went wrong. Try again.`,
  failedIn,
});

export const sentToast = toast("Transfer sent", "send the Transfer");

export const askedToast = toast("File request sent", "send the File request");

export const editedToast = toast("File request saved", "save the File request");

export const closedToasts = {
  completed: toast(
    "File request completed",
    "complete the File request",
    "dialog",
  ),
  cancelled: toast(
    "File request cancelled",
    "cancel the File request",
    "dialog",
  ),
};

export const recalledToast = toast(
  "Transfer recalled",
  "recall the Transfer",
  "dialog",
);

export const erasedToasts = {
  transfer: toast("Transfer erased", "erase the Transfer", "dialog"),
  title: toast(
    "File request’s title erased",
    "erase the File request’s title",
    "dialog",
  ),
};

export const givenToast = toast(
  "Operations team saved",
  "save the Operations team",
);

export const mistakeToasts: Record<MistakeRequest["act"], SubmissionMessages> =
  {
    report: toast("Transfer reported", "report the Transfer", "dialog"),
    right: toast("Answer sent", "send your answer", "dialog"),
    mistake: toast(
      "Transfer marked as a Misdelivery",
      "mark the Transfer as a Misdelivery",
      "dialog",
    ),
    deleted: toast("Copies confirmed deleted", "confirm you deleted them"),
    cannotConfirm: toast("Administrators told", "tell them", "dialog"),
    settle: toast("Copies marked settled", "mark the copies settled", "dialog"),
  };
