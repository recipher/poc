import { data } from "react-router";

import type { PolicyFormResult } from "./policy-forms";

const warnings = ["preview-type", "preview-switch"];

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
  if (typeof intent !== "string" || !warnings.includes(intent)) {
    return serverAction();
  }
  try {
    return await serverAction();
  } catch (error) {
    // Sent elsewhere, to sign in say.
    if (error instanceof Response) throw error;
    return data({ intent, errors: {}, values: {} } satisfies PolicyFormResult, {
      status: 400,
    });
  }
}
