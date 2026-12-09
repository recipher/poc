import {
  isVisible,
  type NotifyingApp,
  notificationWorkflows,
  notifyingApps,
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

/** The Channels, as the table's columns, in order. */
const channels: { channel: Channel; label: string }[] = [
  { channel: "inApp", label: "In-app" },
  { channel: "email", label: "Email" },
];

/**
 * The Notifications tab: the User's Notification preferences (the
 * Impersonated User's during an Impersonation), one row for each App they
 * get Notifications from and can see (as FGA says: ADR 0036), and a switch for each Channel. Read
 * and saved in the browser, on Novu (ADR 0032), with the settings the root
 * made; each switch saves the moment it's flipped.
 */
export default function Notifications() {
  const root = useRouteLoaderData<typeof rootLoader>("root");
  const settings = root?.notifications;
  // A stage with Novu may not send email yet (`infra/novu.ts`' `emailStages`).
  const sendsEmail = root?.sendsEmail ?? false;
  const visibleApps = root?.visibleApps ?? "unavailable";
  const apps = notifyingApps.filter((app) => isVisible(app, visibleApps));
  const { revalidate, state } = useRevalidator();
  const client = useNotifications(settings);
  const { preferences, error, updatePreference } = usePreferences(
    client,
    notificationWorkflows,
  );

  function save(app: NotifyingApp, channel: Channel, enabled: boolean) {
    updatePreference(app.slug, channel, enabled).then(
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
              {apps.map((app) => (
                <TableRow key={app.slug}>
                  <TableCell className="font-medium">{app.label}</TableCell>
                  {channels.map(({ channel, label }) => {
                    // Email shows off, and disabled, on a stage that
                    // doesn't send it, whatever Novu holds.
                    const offered = channel !== "email" || sendsEmail;
                    return (
                      <TableCell key={channel} className="text-center">
                        <Switch
                          aria-label={`${app.label}: ${label}`}
                          // Off until they load, and disabled, so nothing is
                          // flipped before its real state shows.
                          checked={
                            offered &&
                            (preferences?.[app.slug][channel] ?? false)
                          }
                          disabled={!preferences || !offered}
                          onCheckedChange={(enabled) =>
                            save(app, channel, enabled)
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
