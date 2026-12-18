import {
  createManualEvent,
  createManuscript,
  createObservedEvent,
  createSubmission,
  createTrackingSnapshot,
  DomainError,
  DomainValidationError,
  type Manuscript,
  EntityNotFoundError,
  parseExport,
  trackSubmission,
  updateManuscript,
} from '@papertrack/domain';
import { createTestContext } from '@papertrack/domain/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Dexie } from 'dexie';
import { MIGRATIONS, SCHEMA_VERSION } from './database.ts';
import { createLocalStore, type LocalStore } from './local-store.ts';

let databaseCounter = 0;
let databaseName: string;
let store: LocalStore;
let ctx: ReturnType<typeof createTestContext>;

beforeEach(() => {
  databaseName = `papertrack-test-${++databaseCounter}`;
  ctx = createTestContext();
  store = createLocalStore({ databaseName, context: ctx });
});

afterEach(async () => {
  store.close();
  await indexedDB.deleteDatabase(databaseName);
});

/** A manuscript with two submissions, events and a snapshot. */
async function seed() {
  const manuscript = createManuscript({ title: 'Seeded manuscript' }, ctx);
  await store.manuscripts.put(manuscript);
  const rejectedAt = createSubmission(manuscript.id, { journalName: 'First journal' }, ctx);
  ctx.advance(1000);
  const current = createSubmission(manuscript.id, { journalName: 'Second journal' }, ctx);
  await store.submissions.put(rejectedAt);
  await store.submissions.put(current);
  const rejected = createManualEvent(
    { submissionId: rejectedAt.id, eventType: 'rejected', occurredAt: '2026-01-05' },
    ctx,
  );
  const received = createManualEvent(
    { submissionId: current.id, eventType: 'submission_received', occurredAt: '2026-01-10' },
    ctx,
  );
  await store.events.append(rejected);
  await store.events.append(received);
  await store.snapshots.append(
    createTrackingSnapshot(
      {
        submissionId: current.id,
        connectorId: 'test-connector',
        rawStatus: 'Submitted',
        normalizedStatus: 'submission_received',
        sourceType: 'official_tracking_url',
        confidence: 'confirmed',
        evidence: {},
      },
      ctx,
    ),
  );
  return { manuscript, rejectedAt, current };
}

describe('database schema', () => {
  it('opens at the latest schema version', async () => {
    await store.database.open();
    expect(store.database.verno).toBe(SCHEMA_VERSION);
  });
});

describe('migrations', () => {
  it('upgrades version 1 submissions, adding an empty tracking link', async () => {
    const v1 = new Dexie(databaseName);
    v1.version(1).stores(MIGRATIONS[0]!.stores);
    const manuscript = createManuscript({ title: 'Old' }, ctx);
    const { trackingUrl: _omit, ...oldSubmission } = createSubmission(
      manuscript.id,
      { journalName: 'J' },
      ctx,
    );
    await v1.table('manuscripts').put(manuscript);
    await v1.table('submissions').put(oldSubmission);
    v1.close();

    const [submission] = await store.submissions.list();
    expect(submission).toEqual({ ...oldSubmission, trackingUrl: null });
  });
});

describe('manuscripts', () => {
  it('can be created, read, edited and listed', async () => {
    const first = createManuscript({ title: 'First' }, ctx);
    ctx.advance(1000);
    const second = createManuscript({ title: 'Second' }, ctx);
    await store.manuscripts.put(first);
    await store.manuscripts.put(second);

    ctx.advance(1000);
    const edited = updateManuscript(first, { title: 'First, edited' }, ctx);
    await store.manuscripts.put(edited);

    expect(await store.manuscripts.get(first.id)).toEqual(edited);
    expect((await store.manuscripts.list()).map((m) => m.title)).toEqual([
      'First, edited',
      'Second',
    ]);
  });

  it('rejects invalid entities on write', async () => {
    const invalid = { ...createManuscript({ title: 'x' }, ctx), revision: -1 } as Manuscript;
    await expect(store.manuscripts.put(invalid)).rejects.toBeInstanceOf(DomainValidationError);
    expect(await store.manuscripts.list()).toEqual([]);
  });

  it('deletes a manuscript together with its submissions, events and snapshots', async () => {
    const { manuscript } = await seed();
    const other = createManuscript({ title: 'Unrelated' }, ctx);
    await store.manuscripts.put(other);
    const otherSubmission = createSubmission(other.id, { journalName: 'Other' }, ctx);
    await store.submissions.put(otherSubmission);

    await store.manuscripts.delete(manuscript.id);

    expect(await store.manuscripts.list()).toEqual([other]);
    expect(await store.submissions.list()).toEqual([otherSubmission]);
    expect(await store.events.list()).toEqual([]);
    expect(await store.snapshots.list()).toEqual([]);
  });
});

describe('submissions', () => {
  it('can be attached to a manuscript several times', async () => {
    const { manuscript, rejectedAt, current } = await seed();
    const submissions = await store.submissions.listByManuscript(manuscript.id);
    expect(submissions.map((s) => s.id)).toEqual([current.id, rejectedAt.id]);
  });

  it('are stored with their implicit manuscript in one step', async () => {
    const tracked = trackSubmission({ publisherId: 'mdpi' }, ctx);
    await store.submissions.putTracked(tracked);
    expect(await store.manuscripts.list()).toEqual([tracked.manuscript]);
    expect(await store.submissions.list()).toEqual([tracked.submission]);
  });

  it('store nothing when a tracked submission is invalid', async () => {
    const tracked = trackSubmission({ publisherId: 'mdpi' }, ctx);
    const broken = { ...tracked, submission: { ...tracked.submission, revision: -1 } };
    await expect(store.submissions.putTracked(broken)).rejects.toBeInstanceOf(
      DomainValidationError,
    );
    expect(await store.manuscripts.list()).toEqual([]);
  });

  it('require an existing manuscript', async () => {
    const orphan = createSubmission('missing-manuscript', { journalName: 'J' }, ctx);
    await expect(store.submissions.put(orphan)).rejects.toBeInstanceOf(EntityNotFoundError);
  });

  it('cascade to their own events and snapshots only', async () => {
    const { rejectedAt, current } = await seed();
    await store.submissions.delete(current.id);

    expect(await store.submissions.get(current.id)).toBeUndefined();
    expect(await store.snapshots.list()).toEqual([]);
    expect((await store.events.list()).map((e) => e.submissionId)).toEqual([rejectedAt.id]);
  });
});

describe('editorial events', () => {
  it('are listed in chronological order', async () => {
    const { current } = await seed();
    await store.events.append(
      createManualEvent(
        { submissionId: current.id, eventType: 'editor_assigned', occurredAt: '2026-01-20' },
        ctx,
      ),
    );
    await store.events.append(
      createManualEvent(
        {
          submissionId: current.id,
          eventType: 'technical_check_completed',
          occurredAt: '2026-01-12',
        },
        ctx,
      ),
    );

    const events = await store.events.listBySubmission(current.id);
    expect(events.map((e) => e.eventType)).toEqual([
      'submission_received',
      'technical_check_completed',
      'editor_assigned',
    ]);
  });

  it('are appended idempotently', async () => {
    const { current } = await seed();
    const observation = {
      submissionId: current.id,
      eventType: 'editor_assigned' as const,
      rawStatus: 'With Editor',
      occurredAt: null,
      sourceType: 'official_tracking_url' as const,
      sourceReference: 'test-connector',
      confidence: 'confirmed' as const,
    };
    const first = await store.events.append(createObservedEvent(observation, ctx));
    ctx.advance(86_400_000);
    const repeated = await store.events.append(createObservedEvent(observation, ctx));

    expect(first.inserted).toBe(true);
    expect(repeated).toEqual({ inserted: false, record: first.record });
    expect(await store.events.listBySubmission(current.id)).toHaveLength(2);
  });

  it('require an existing submission', async () => {
    const event = createManualEvent({ submissionId: 'missing', eventType: 'accepted' }, ctx);
    await expect(store.events.append(event)).rejects.toBeInstanceOf(EntityNotFoundError);
  });

  it('can be deleted only when entered manually', async () => {
    const { current } = await seed();
    const manual = createManualEvent({ submissionId: current.id, eventType: 'accepted' }, ctx);
    await store.events.append(manual);
    const { record: observed } = await store.events.append(
      createObservedEvent(
        {
          submissionId: current.id,
          eventType: 'decision_pending',
          rawStatus: 'Decision in Process',
          occurredAt: null,
          sourceType: 'official_tracking_url',
          sourceReference: 'test-connector',
          confidence: 'confirmed',
        },
        ctx,
      ),
    );

    await store.events.deleteManual(manual.id);
    await expect(store.events.deleteManual(observed.id)).rejects.toBeInstanceOf(DomainError);
    await expect(store.events.deleteManual('missing')).rejects.toBeInstanceOf(EntityNotFoundError);

    const remaining = await store.events.listBySubmission(current.id);
    expect(remaining.map((e) => e.id)).toContain(observed.id);
    expect(remaining.map((e) => e.id)).not.toContain(manual.id);
  });
});

describe('tracking observations', () => {
  function observation(submissionId: string, key: string) {
    return {
      submission: null,
      manuscript: null,
      events: [
        createObservedEvent(
          {
            submissionId,
            eventType: 'under_review',
            rawStatus: 'Under Review',
            occurredAt: null,
            sourceType: 'official_tracking_url',
            sourceReference: 'test-connector',
            confidence: 'confirmed',
            sourceEventId: key,
          },
          ctx,
        ),
      ],
      snapshot: createTrackingSnapshot(
        {
          submissionId,
          connectorId: 'test-connector',
          rawStatus: 'Under Review',
          normalizedStatus: 'under_review',
          sourceType: 'official_tracking_url',
          confidence: 'confirmed',
          evidence: {},
        },
        ctx,
      ),
    };
  }

  it('are stored together, skipping events seen before', async () => {
    const { current } = await seed();
    expect(await store.recordObservation(observation(current.id, 'a'))).toEqual({
      insertedEvents: 1,
    });
    expect(await store.recordObservation(observation(current.id, 'a'))).toEqual({
      insertedEvents: 0,
    });
    expect(await store.snapshots.listBySubmission(current.id)).toHaveLength(3);
    expect(await store.events.listBySubmission(current.id)).toHaveLength(2);
  });

  it('store nothing when any part is invalid', async () => {
    const { current, manuscript } = await seed();
    const broken = {
      ...observation(current.id, 'b'),
      manuscript: { ...manuscript, title: 'Changed' },
      snapshot: { ...observation(current.id, 'b').snapshot, submissionId: 'missing' },
    };
    await expect(store.recordObservation(broken)).rejects.toBeInstanceOf(EntityNotFoundError);
    expect((await store.manuscripts.get(manuscript.id))?.title).toBe('Seeded manuscript');
    expect(await store.events.listBySubmission(current.id)).toHaveLength(1);
  });
});

describe('persistence', () => {
  it('keeps data after the database is closed and reopened', async () => {
    const { manuscript } = await seed();
    store.close();

    store = createLocalStore({ databaseName, context: ctx });
    expect(await store.manuscripts.get(manuscript.id)).toEqual(manuscript);
    expect(await store.submissions.list()).toHaveLength(2);
    expect(await store.events.list()).toHaveLength(2);
  });
});

describe('export, import and deletion', () => {
  it('exports everything in the documented format', async () => {
    await seed();
    const exported = await store.exportData();

    expect(exported.format).toBe('papertrack-export');
    expect(exported.exportedAt).toBe(ctx.now().toISOString());
    expect(parseExport(JSON.parse(JSON.stringify(exported)))).toEqual(exported);
    expect(exported.data.manuscripts).toHaveLength(1);
    expect(exported.data.submissions).toHaveLength(2);
    expect(exported.data.events).toHaveLength(2);
    expect(exported.data.snapshots).toHaveLength(1);
  });

  it('restores a backup into another store, replacing its content', async () => {
    await seed();
    const backup = parseExport(JSON.parse(JSON.stringify(await store.exportData())));

    const other = createLocalStore({ databaseName: `${databaseName}-restore`, context: ctx });
    try {
      await other.manuscripts.put(createManuscript({ title: 'Will be replaced' }, ctx));
      const summary = await other.importData(backup.data);

      expect(summary).toEqual({ manuscripts: 1, submissions: 2, events: 2, snapshots: 1 });
      expect((await other.exportData()).data).toEqual(backup.data);
    } finally {
      other.close();
      await indexedDB.deleteDatabase(`${databaseName}-restore`);
    }
  });

  it('leaves existing data untouched when an import is invalid', async () => {
    await seed();
    const before = await store.exportData();
    const broken = structuredClone(before.data);
    broken.submissions[0]!.manuscriptId = 'missing';

    await expect(store.importData(broken)).rejects.toBeInstanceOf(DomainValidationError);
    expect((await store.exportData()).data).toEqual(before.data);
  });

  it('deletes all local data', async () => {
    await seed();
    await store.clear();
    const { data } = await store.exportData();
    expect(data).toEqual({ manuscripts: [], submissions: [], events: [], snapshots: [] });
  });
});
