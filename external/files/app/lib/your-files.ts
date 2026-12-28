/** A Counterparty's one page, and where its people send us files. */
export const yourFilesPath = "/your-files";
export const sendToUsPath = "/your-files/send";

/** The search parameter that says which page of each of its lists to show. */
export const listParams = { out: "for-you", in: "you-sent" } as const;

/** Our side's name, to a Counterparty: its Operations team's, or ours. */
export const ourName = (operationsTeam: string | null) =>
  operationsTeam ?? "our operations team";
