// What the hand-run job scripts (`npm run carry-over`, `npm run
// timesheet-reminders`) publish with: the linked Bus's publisher, noting
// each Event it publishes, so the script can say what it sent.
import type { TimeEvent } from "@poc/events";
import { eventBridgePublisher, type Publisher } from "@poc/events/server";
import { Resource } from "sst";

/** The Bus's publisher, and the detail-type of each Event it published. */
export function notingPublisher(): {
  publisher: Publisher<TimeEvent>;
  published: string[];
} {
  const bus = eventBridgePublisher(() => Resource.Bus.name);
  const published: string[] = [];
  return {
    published,
    publisher: {
      async publish(events, options) {
        await bus.publish(events, options);
        published.push(...events.map(({ detailType }) => detailType));
      },
    },
  };
}

/** "Published 3 Events, 1 Carry-over expiring.", by detail-type. */
export function publishedText(detailTypes: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const type of detailTypes) counts.set(type, (counts.get(type) ?? 0) + 1);
  const each = [...counts].map(([type, count]) => `, ${count} ${type}`);
  return `Published ${detailTypes.length} Events${each.join("")}.`;
}
