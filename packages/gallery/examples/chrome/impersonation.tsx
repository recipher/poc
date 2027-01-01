import { SignInAsDialog } from "@poc/chrome/components/impersonation";
import { useState } from "react";

function nothing() {}

/** The dialog, whose request for the listed Users gets `answer`. */
function Dialog({ answer }: { answer: () => Promise<Response> }) {
  // Before the dialog's own effect asks.
  useState(() => {
    window.fetch = answer;
  });
  return <SignInAsDialog open onOpenChange={nothing} />;
}

const users = [
  { name: "Aisha Khan", email: "aisha@example.com", choosable: true },
  { name: "Tom Reed", email: "tom@example.com", choosable: true },
  { email: "priya@example.com", choosable: false, reason: "blocked" },
];

export function Loaded() {
  return <Dialog answer={() => Promise.resolve(Response.json({ users }))} />;
}

export function Loading() {
  return <Dialog answer={() => new Promise(nothing)} />;
}

export function CouldntLoad() {
  return <Dialog answer={() => Promise.reject(new Error("Offline"))} />;
}
