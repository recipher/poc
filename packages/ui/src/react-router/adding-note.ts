import { useState } from "react";
import { useActionData, useNavigation } from "react-router";

/**
 * For the `form` of `patterns/notes`: whether a Note is being added, and how many
 * the page has added. One counts once its submission ends with no action data, as
 * the action redirected back to the page. Anything else, a Nudge included, leaves
 * what was typed alone.
 */
export function useAddingNote() {
  const navigation = useNavigation();
  const adding =
    navigation.state !== "idle" && navigation.formData?.has("text") === true;
  const actionData = useActionData();
  const [wasAdding, setWasAdding] = useState(adding);
  const [added, setAdded] = useState(0);
  if (adding !== wasAdding) {
    setWasAdding(adding);
    if (!adding && actionData == null) setAdded(added + 1);
  }
  return { adding, added };
}
