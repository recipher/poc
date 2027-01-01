import {
  DocumentIcon,
  InboxArrowDownIcon,
  UserIcon,
} from "@heroicons/react/20/solid";
import type { Noun } from "@poc/ui/lib/noun";
import { RecordNotFound } from "@poc/ui/patterns/empty-state";
import type { ComponentProps } from "react";
import { isRouteErrorResponse } from "react-router";

import { counterpartyNoun, fileRequestNoun, transferNoun } from "../lib/nouns";
import { BackToList } from "./back-to";

type Icon = ComponentProps<typeof RecordNotFound>["icon"];

/** A page's error boundary, which passes on any error but a 404 to the root's. */
const notFound = (noun: Noun, icon: Icon) =>
  function NotFound({ error }: { error: unknown }) {
    if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
    return (
      <>
        <BackToList />
        <RecordNotFound icon={icon} noun={noun} />
      </>
    );
  };

export const TransferNotFound = notFound(transferNoun, DocumentIcon);
export const FileRequestNotFound = notFound(
  fileRequestNoun,
  InboxArrowDownIcon,
);
export const CounterpartyNotFound = notFound(counterpartyNoun, UserIcon);
