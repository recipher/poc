export function meta() {
  return [{ title: "Accounts" }];
}

/** Beside the list when no account is selected. */
export default function AccountsIndex() {
  return <div className="text-sm text-muted-foreground">Select an account</div>;
}
