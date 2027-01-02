import { data } from "react-router";

import type { PolicyFormResult } from "./policy-forms";

/** What a Type's dialog asks for each of its warnings with. */
const warningIntents = ["preview-type", "preview-switch"] as const;
export type WarningIntent = (typeof warningIntents)[number];

/**
 * A Policy page's action, as the browser calls it: what a Type's dialog asks
 * for its warnings answers nothing where the server refuses it or can't be
 * reached, rather than putting an error in place of the page, and of what's
 * typed in the dialog. A warning never stops a save.
 */
export async function actionKeepingDialog(
  request: Request,
  serverAction: () => Promise<unknown>,
) {
  const intent = (await request.clone().formData()).get("intent");
  const asks = warningIntents.find((one) => one === intent);
  if (!asks) return serverAction();
  try {
    return await serverAction();
  } catch (error) {
    // Sent elsewhere, to sign in say.
    if (error instanceof Response) throw error;
    return data(
      { intent: asks, errors: {}, values: {} } satisfies PolicyFormResult,
      {
        status: 400,
      },
    );
  }
}

/** Whether a Policy page's action answers that it saved, or did what was asked. */
export const isSaved = (answer: unknown) =>
  typeof answer === "object" && answer !== null && "ok" in answer;
