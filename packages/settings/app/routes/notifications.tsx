import {
  isVisible,
  notificationWorkflows,
  notifyingApps,
  timeRequestsWorkflow,
} from "@poc/chrome/apps";
import {
  type Channel,
  useNotifications,
  usePreferences,
} from "@poc/notifications";
import { Button } from "@poc/ui/components/button";
import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { Switch } from "@poc/ui/components/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { useRevalidator, useRouteLoaderData } from "react-router";

import type { loader as rootLoader } from "../root";

const channels: { channel: Channel; label: string }[] = [
  { channel: "inApp", label: "In-app" },
  { channel: "email", label: "Email" },
];

/** Each row's workflow, by the row's key: an App's, or Time's second. */
const workflows = {
  ...notificationWorkflows,
  timeRequests: timeRequestsWorkflow,
};

interface Row {
  key: keyof typeof workflows;
  label: string;
  /** What it covers, where that's not all its App tells of. */
  covers?: string;
}

const timeRequestsRow: Row = {
  key: "timeRequests",
  label: "Time off requests",
  covers: "Requests you may decide, and reminders of them",
};

/**
 * Notification preferences per visible App (ADR 0036, ADR 0032), and Time's
 * second, for whoever may decide requests (ADR 0126).
 */
export default function Notifications() {
  const root = useRouteLoaderData<typeof rootLoader>("root");
  const settings = root?.notifications;
  const sendsEmail = root?.sendsEmail ?? false;
  const visibleApps = root?.visibleApps ?? "unavailable";
  const rows = notifyingApps
    .filter((app) => isVisible(app, visibleApps))
    .flatMap(({ slug, label }): Row[] =>
      slug === "time" && root?.decidesRequests
        ? [{ key: slug, label }, timeRequestsRow]
        : [{ key: slug, label }],
    );
  const { revalidate, state } = useRevalidator();
  const client = useNotifications(settings);
  const { preferences, error, updatePreference } = usePreferences(
    client,
    workflows,
  );

  function save(key: Row["key"], channel: Channel, enabled: boolean) {
    updatePreference(key, channel, enabled).then(
      () => toastSuccess("Saved"),
      (failure: Error) => toastError(`Couldn't save: ${failure.message}`),
    );
  }

  return (
    <section
      aria-labelledby="notifications-heading"
      className="flex flex-col gap-4"
    >
      <h2 id="notifications-heading" className="text-xl font-semibold">
        Notifications
      </h2>
      {!settings ? (
        <p className="text-sm text-muted-foreground">
          Notifications aren’t set up here.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Choose which Apps tell you about their changes, in the app and by
            email. Each switch saves as you flip it.
          </p>
          {!sendsEmail && (
            <p className="text-sm text-muted-foreground">
              Email isn’t set up here, so Notifications come in the app only.
            </p>
          )}
          {visibleApps === "unavailable" && (
            <div className="flex items-center gap-4">
              <p className="text-sm text-muted-foreground">
                Couldn’t check which Apps you see, so none are listed.
              </p>
              <Button
                variant="outline"
                size="sm"
                disabled={state === "loading"}
                onClick={() => void revalidate()}
              >
                Try again
              </Button>
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              Couldn’t load your Notification preferences: {error.message}
            </p>
          )}
          <Table aria-label="Notification preferences" className="max-w-xl">
            <TableHeader>
              <TableRow>
                <TableHead>App</TableHead>
                {channels.map(({ channel, label }) => (
                  <TableHead key={channel} className="w-24 text-center">
                    {label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ key, label: rowLabel, covers }) => (
                <TableRow key={key}>
                  <TableCell className="font-medium whitespace-normal">
                    {rowLabel}
                    {covers && (
                      <p
                        id={`${key}-covers`}
                        className="font-normal text-muted-foreground"
                      >
                        {covers}
                      </p>
                    )}
                  </TableCell>
                  {channels.map(({ channel, label }) => {
                    const offered = channel !== "email" || sendsEmail;
                    return (
                      <TableCell key={channel} className="text-center">
                        <Switch
                          aria-label={`${rowLabel}: ${label}`}
                          aria-describedby={covers && `${key}-covers`}
                          // Off until they load, and disabled, so nothing is
                          // flipped before its real state shows.
                          checked={
                            offered && (preferences?.[key][channel] ?? false)
                          }
                          disabled={!preferences || !offered}
                          onCheckedChange={(enabled) =>
                            save(key, channel, enabled)
                          }
                        />
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </section>
  );
}
