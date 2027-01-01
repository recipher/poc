import type * as React from "react";

/** What a form that an App draws for a pattern must take, its `children` included. */
export type AppFormProps = Omit<
  React.ComponentProps<"form">,
  "action" | "method" | "encType" | "ref"
>;
