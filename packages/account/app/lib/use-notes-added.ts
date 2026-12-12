import { useState } from "react";
import { useActionData, useNavigation } from "react-router";

/** Whether a submission is the Note form's, which alone sends `text`. */
const addsANote = (form: FormData) => form.has("text");

/**
 * How many Notes the page has added: one more each time the Note form's
 * submission ends with no action data, as the action redirected back to the
 * page. Key the form by it, so it starts again, empty, after each.
 * Anything else, a Nudge included, leaves what was typed alone. Given
 * `adds`, it counts the submissions it says yes to instead, such as the
 * Members tab's adding a member.
 */
export function useNotesAdded(adds: (form: FormData) => boolean = addsANote) {
  const navigation = useNavigation();
  // Submitting the form, or loading the page after it.
  const adding =
    navigation.state !== "idle" &&
    navigation.formData !== undefined &&
    adds(navigation.formData);
  const actionData = useActionData();
  const [wasAdding, setWasAdding] = useState(adding);
  const [added, setAdded] = useState(0);
  if (adding !== wasAdding) {
    setWasAdding(adding);
    if (!adding && actionData == null) setAdded(added + 1);
  }
  return added;
}
