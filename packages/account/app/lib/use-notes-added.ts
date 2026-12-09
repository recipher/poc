import { useState } from "react";
import { useActionData, useNavigation } from "react-router";

/**
 * How many Notes the page has added: one more each time the Note form's
 * submission ends with no action data, as the action redirected back to the
 * page. Key the form by it, so it starts again, empty, after each.
 * Anything else, a Nudge included, leaves what was typed alone.
 */
export function useNotesAdded() {
  const navigation = useNavigation();
  // Submitting the Note form, or loading the page after it.
  const adding =
    navigation.state !== "idle" && navigation.formData?.has("text") === true;
  const actionData = useActionData();
  const [wasAdding, setWasAdding] = useState(adding);
  const [added, setAdded] = useState(0);
  if (adding !== wasAdding) {
    setWasAdding(adding);
    if (!adding && actionData == null) setAdded(added + 1);
  }
  return added;
}
