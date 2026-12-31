import { type Location, useLocation, useNavigate } from "react-router";

/**
 * The form's own navigations (choosing a Pay group or Cycle, submitting)
 * carry its `form`, the key of the location it opened at, so it stays the
 * same form. Any other way to its address, such as the App header's
 * Generate schedules while it's open, carries none, and opens it afresh.
 */
export interface GenerateFormState {
  form: string;
}

export function generateFormOf(location: Location): string {
  const state = location.state as GenerateFormState | null;
  return state?.form ?? location.key;
}

export function useGenerateFormNavigate() {
  const location = useLocation();
  const navigate = useNavigate();
  return (params: URLSearchParams) => {
    const query = params.toString();
    void navigate(
      { search: query ? `?${query}` : "" },
      {
        replace: true,
        state: { form: generateFormOf(location) } satisfies GenerateFormState,
      },
    );
  };
}
