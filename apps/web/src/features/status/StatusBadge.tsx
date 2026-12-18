import type { EditorialEvent } from '@papertrack/domain';
import { STATUS_META, TONE_CLASSES } from './status-meta.ts';

const badge =
  'inline-flex max-w-full items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset';

/**
 * The status an event represents. An event without a normalized type shows
 * its original wording, marked as not mapped: nothing is invented.
 */
export function StatusBadge({
  event,
}: {
  event: Pick<EditorialEvent, 'eventType' | 'rawStatus'> | null;
}) {
  if (event === null) {
    return <span className={`${badge} ${TONE_CLASSES.unknown}`}>No status recorded</span>;
  }
  if (event.eventType === null) {
    return (
      <span
        className={`${badge} ${TONE_CLASSES.unknown}`}
        title="This status has no reliable equivalent among PaperTrack's normalized statuses."
      >
        <span className="truncate">“{event.rawStatus}”</span>
        <span className="ml-1.5 font-normal text-slate-500">· not mapped</span>
      </span>
    );
  }
  const meta = STATUS_META[event.eventType];
  return <span className={`${badge} ${TONE_CLASSES[meta.tone]}`}>{meta.label}</span>;
}
