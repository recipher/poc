/**
 * Who an `Approval workflow changed` Event is told to, and what (ADR 0126):
 * the Account Owner, found as `owner` of the Account by FGA's ListUsers (ADR
 * 0072), unless the change was theirs. It's about the Account, so follows
 * their Notification preference for Account, but opens in Time.
 */

import type { ApprovalWorkflowChangedEvent } from "@poc/events";
import type { UserLister } from "@poc/fga";
import { subscriberId } from "@poc/notifications/server";

import { accountChanged } from "../novu/setup.ts";
import { type FoundNotification, keys } from "./recipients.ts";

/** One User's Notification that an Account's Approval workflow changed. */
export interface ApprovalWorkflowNotification extends FoundNotification<
  typeof accountChanged
> {
  data: {
    app: "time";
    /** Where it opens in Time: the Account's page in Approvals. */
    path: string;
    /** `account-changed`'s in-app step passes both on, as a record Event's. */
    kind: "changed";
    recordId: string;
  };
}

/**
 * The Notifications an `Approval workflow changed` makes: "Ana Silva changed
 * how Leave is approved for Acme.", and that it's back to the default if it
 * is. Throws whatever FGA throws, so the Event is retried.
 */
export async function approvalWorkflowNotifications(
  { detail }: ApprovalWorkflowChangedEvent,
  users: UserLister,
): Promise<ApprovalWorkflowNotification[]> {
  const { by, accountId, accountName, workflow: steps, path } = detail;
  const owners = keys(
    await users.usersOf(`account:${accountId}`, "owner"),
    new Set([subscriberId(by.email)]),
  );
  const changed = `${by.name} changed how Leave is approved for ${accountName}.`;
  return owners.map((to) => ({
    workflow: accountChanged,
    to,
    subject: "Leave approval",
    body:
      steps === "default" ? `${changed} It’s back to the default.` : changed,
    data: { app: "time", path, kind: "changed", recordId: accountId },
  }));
}
