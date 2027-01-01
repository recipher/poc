import { useId } from "react";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { Textarea } from "@poc/ui/components/textarea";

import type { ContentsField } from "../lib/send-checks";
import { maxMessageLength, maxTitleLength } from "../lib/transfers";
import type { FieldOf } from "./save-form";

export function WordsFields({
  field,
  title,
  onTitle,
  message,
  onMessage,
  disabled = false,
}: {
  field: FieldOf<ContentsField>;
  title: string;
  onTitle: (title: string) => void;
  message: string;
  onMessage: (message: string) => void;
  disabled?: boolean;
}) {
  const messageId = useId();
  return (
    <>
      <FormField
        {...field("title")}
        label="Title"
        hint="Leave out personal details, such as someone’s name."
      >
        {(control) => (
          <Input
            {...control}
            name="title"
            required
            value={title}
            maxLength={maxTitleLength}
            disabled={disabled}
            onChange={(event) => onTitle(event.target.value)}
          />
        )}
      </FormField>
      <FormField name="message" id={messageId} label="Message (optional)">
        {(control) => (
          <Textarea
            {...control}
            name="message"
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
