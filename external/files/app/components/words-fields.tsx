import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { Textarea } from "@poc/ui/components/textarea";
import { useId } from "react";

import { maxMessageLength, maxTitleLength } from "../lib/transfers";

/** A Transfer's title and message. */
export function WordsFields({
  title,
  onTitle,
  message,
  onMessage,
  disabled = false,
}: {
  title: string;
  onTitle: (title: string) => void;
  message: string;
  onMessage: (message: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <>
      <FormField
        name="title"
        id={`${id}-title`}
        label="Title"
        hint="Leave out personal details, such as someone’s name."
      >
        {(control) => (
          <Input
            {...control}
            value={title}
            maxLength={maxTitleLength}
            disabled={disabled}
            onChange={(event) => onTitle(event.target.value)}
          />
        )}
      </FormField>
      <FormField name="message" id={`${id}-message`} label="Message (optional)">
        {(control) => (
          <Textarea
            {...control}
            value={message}
            maxLength={maxMessageLength}
            disabled={disabled}
            onChange={(event) => onMessage(event.target.value)}
          />
        )}
      </FormField>
    </>
  );
}
