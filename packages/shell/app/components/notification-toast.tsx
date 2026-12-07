import type { BellNotification } from "@poc/chrome/components/notification-bell";
import { isPlainClick } from "@poc/frame/click";
import { dismissToasts } from "@poc/ui/components/sonner";

/**
 * A new Notification's toast: its sentence, as a link that opens as its row
 * in the bell's sheet does (`onOpen`, then closing the toast on a plain
 * click), or as plain text if its row can't be opened.
 */
export function NotificationToast({
  notification,
  onOpen,
}: {
  notification: BellNotification;
  onOpen(event: React.MouseEvent<HTMLAnchorElement>): void;
}) {
  const sentence = (
    <>
      <span className="block font-medium">{notification.subject}</span>
      <span className="block text-muted-foreground">{notification.body}</span>
    </>
  );
  const { link } = notification;
  if (!link) return <p>{sentence}</p>;
  return (
    <a
      href={link.href}
      target={link.target}
      className="block cursor-pointer"
      onClick={(event) => {
        onOpen(event);
        if (isPlainClick(event)) dismissToasts();
      }}
    >
      {sentence}
    </a>
  );
}
