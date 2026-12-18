import { type EditorialEvent, isManualEvent } from '@papertrack/domain';
import { formatDate, formatDateOrInstant } from '../../lib/dates.ts';
import { StatusBadge } from '../status/StatusBadge.tsx';

const CONFIDENCE_LABEL: Record<EditorialEvent['confidence'], string> = {
  confirmed: 'confirmed',
  inferred: 'inferred',
  manual: 'entered by you',
  unknown: 'confidence unknown',
};

const SOURCE_LABEL: Record<EditorialEvent['sourceType'], string> = {
  official_api: 'Official API',
  official_tracking_url: 'Tracking URL',
  official_portal_session: 'Portal (extension)',
  manual_user_input: 'Manual',
  derived: 'Derived',
};

/** Where an event came from: manual entries and automatic observations look different. */
function SourceTag({ event }: { event: EditorialEvent }) {
  const manual = isManualEvent(event);
  return (
    <span
      className={`rounded px-1.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase ${
        manual ? 'bg-slate-100 text-slate-600' : 'bg-brand-navy text-white'
      }`}
      title={`Source: ${SOURCE_LABEL[event.sourceType]}${
        event.sourceReference ? ` (${event.sourceReference})` : ''
      } · ${CONFIDENCE_LABEL[event.confidence]}`}
    >
      {manual ? 'Manual' : `Automatic · ${SOURCE_LABEL[event.sourceType]}`}
    </span>
  );
}

/** Editorial history of a submission, oldest first. */
export function Timeline({
  events,
  onDeleteManual,
}: {
  events: readonly EditorialEvent[];
  onDeleteManual: (event: EditorialEvent) => void;
}) {
  return (
    <ol
      aria-label="Editorial timeline"
      className="relative space-y-6 border-l-2 border-[#dce8ee] pl-6"
    >
      {events.map((event, index) => {
        const isLatest = index === events.length - 1;
        return (
          <li key={event.id} className="relative">
            <span
              aria-hidden
              className={`absolute top-1 -left-[33px] size-4 rounded-full border-[3px] bg-white ${
                isLatest ? 'border-brand-teal' : 'border-brand-navy'
              }`}
            />
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge event={event} />
              <SourceTag event={event} />
            </div>
            <p className="mt-1.5 text-sm">
              {event.occurredAt ? (
                <time dateTime={event.occurredAt}>{formatDateOrInstant(event.occurredAt)}</time>
              ) : (
                <span className="text-brand-slate">
                  Date not reported · recorded {formatDate(event.observedAt)}
                </span>
              )}
            </p>
            {event.eventType !== null && event.rawStatus && (
              <p className="mt-1 text-sm text-brand-slate">
                As shown by the source: “{event.rawStatus}”
              </p>
            )}
            {event.note && (
              <p className="mt-1 text-sm whitespace-pre-line text-brand-slate">{event.note}</p>
            )}
            {isManualEvent(event) && (
              <button
                type="button"
                onClick={() => onDeleteManual(event)}
                className="mt-1 text-xs text-brand-slate underline-offset-2 hover:text-red-700 hover:underline"
              >
                Delete entry
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
