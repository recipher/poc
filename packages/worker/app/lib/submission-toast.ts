import { toastSuccess } from "@poc/ui/components/sonner";
import { useEffect, useRef } from "react";
import { useActionData, useLocation, useNavigation } from "react-router";

/**
 * Shows a success toast once this page's own submission saves: `saved` gets
 * what was submitted and gives the message, naming the record ("Saved Ada
 * Lovelace").
 *
 * The page that submitted shows it, so nothing carries it across the
 * redirect. A save redirects, either to another page (add and edit, to the
 * detail page), seen while this page is still here loading it, or back to
 * this page (Archive and restore), seen once it's done with no action data.
 * Action data means the save was refused and the page shows why. A thrown
 * error leaves for the error page, and a Nudge's revalidation or a reload
 * submits nothing, so none of those shows a toast.
 */
export function useSubmissionToast(saved: (submitted: FormData) => string) {
  const navigation = useNavigation();
  const { pathname } = useLocation();
  const actionData = useActionData();
  // What this page submitted, until its submission ends.
  const submitted = useRef<FormData | undefined>(undefined);
  const message = useRef(saved);

  useEffect(() => {
    message.current = saved;
  });

  useEffect(() => {
    if (navigation.state === "submitting") {
      const posted =
        navigation.formMethod !== "GET" &&
        new URL(navigation.formAction, "http://here").pathname === pathname;
      submitted.current = posted ? navigation.formData : undefined;
      return;
    }
    const form = submitted.current;
    if (!form) return;
    if (navigation.state === "loading") {
      // Redirected to another page: saved. This page is about to go.
      if (navigation.location.pathname === pathname) return;
    } else if (actionData != null) {
      // Back here with the reason it was refused.
      submitted.current = undefined;
      return;
    }
    submitted.current = undefined;
    toastSuccess(message.current(form));
  }, [navigation, pathname, actionData]);
}
