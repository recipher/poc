/** A Counterparty's one page, and where its people send us files. */
export const yourFilesPath = "/your-files";
export const sendToUsPath = "/your-files/send";

/** The search parameter that says which File request is being answered. */
export const answerParam = "request";

/** Where they answer the File request `id`. */
export const answerPath = (id: string) =>
  `${sendToUsPath}?${answerParam}=${id}`;

/** The search parameter that says which page of each of its lists to show. */
export const listParams = { out: "for-you", in: "you-sent" } as const;
export const requestsParam = "we-need";

/** Our side's name, to a Counterparty: its Operations team's, or ours. */
export const ourName = (operationsTeam: string | null) =>
  operationsTeam ?? "our operations team";
