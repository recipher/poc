import { useState } from "react";
import { useActionData, useNavigation } from "react-router";

/**
 * For a form that stays on the page to add another: whether one is being added, and
 * how many the page has added, to key the form by, so that it starts again, empty,
 * after each. The form is the one submitted with these `fields`, such as an
 * `intent`. One counts once its submission ends with no action data, as the action
 * redirected back to the page. Anything else, a Nudge included, leaves what was
 * typed alone.
 */
export function useAdding(fields: Record<string, string>) {
  return useAdded((form) =>
    Object.entries(fields).every(([name, value]) => form.get(name) === value),
  );
}

/** `useAdding` for the `form` of `patterns/notes`. */
export function useAddingNote() {
  return useAdded((form) => form.has("text"));
}

/** For the `editing` of `patterns/closures-and-holidays`. */
export function useEditingDays() {
  const { added } = useAdding({ day: "closure", intent: "add" });
  return { saving: useNavigation().formData?.has("day") === true, added };
}

function useAdded(adds: (form: FormData) => boolean) {
  const navigation = useNavigation();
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
  return { adding, added };
}
