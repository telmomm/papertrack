import { type DomainContext, nowIso, systemContext } from './context.ts';
import { parseWith } from './parse.ts';
import { type TrackingSnapshot, TrackingSnapshotSchema } from './schemas.ts';

export type TrackingSnapshotInput = Omit<TrackingSnapshot, 'id' | 'observedAt'>;

/** Record what a connector observed at a point in time. Snapshots are append-only. */
export function createTrackingSnapshot(
  input: TrackingSnapshotInput,
  ctx: DomainContext = systemContext,
): TrackingSnapshot {
  return parseWith(
    TrackingSnapshotSchema,
    { ...input, id: ctx.newId(), observedAt: nowIso(ctx) },
    'Invalid tracking snapshot',
  );
}
