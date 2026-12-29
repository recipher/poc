export const yourFilesPath = "/your-files";
export const sendToUsPath = "/your-files/send";

export const answerParam = "request";

export const answerPath = (id: string) =>
  `${sendToUsPath}?${answerParam}=${id}`;

export const listParams = { out: "for-you", in: "you-sent" } as const;
export const requestsParam = "we-need";

export const ourName = (operationsTeam: string | null) =>
  operationsTeam ?? "our operations team";
