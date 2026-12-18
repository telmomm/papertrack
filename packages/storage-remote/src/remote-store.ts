import {
  type AppendResult,
  DomainError,
  DomainValidationError,
  type EditorialEvent,
  EntityNotFoundError,
  type ImportSummary,
  type Manuscript,
  type PaperTrackExport,
  type PaperTrackStore,
  type Submission,
  type TrackingSnapshot,
} from '@papertrack/domain';

export interface RemoteStoreOptions {
  /** Defaults to the global `fetch`. */
  fetch?: typeof fetch;
  /** Defaults to `/api/v1/data` (same origin). */
  baseUrl?: string;
}

/** The server could not be reached, or answered something unexpected. */
export class RemoteStoreError extends Error {
  override name = 'RemoteStoreError';

  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}

interface ErrorBody {
  error?: {
    code?: string;
    message?: string;
    issues?: string[];
    fieldErrors?: Record<string, string>;
    entity?: string;
    id?: string;
  };
}

/**
 * {@link PaperTrackStore} over the PaperTrack server: the data of the
 * signed-in user. Errors come back as the same domain errors a local store
 * throws, so the app handles both alike.
 */
export function createRemoteStore(options: RemoteStoreOptions = {}): PaperTrackStore {
  const doFetch = options.fetch ?? ((input, init) => fetch(input, init));
  const base = options.baseUrl ?? '/api/v1/data';
  const path = (...parts: string[]) => [base, ...parts.map(encodeURIComponent)].join('/');

  async function request(method: string, url: string, body?: unknown): Promise<Response> {
    let response: Response;
    try {
      const init: RequestInit = {
        method,
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
      };
      if (body !== undefined) {
        init.headers = { accept: 'application/json', 'content-type': 'application/json' };
        init.body = JSON.stringify(body);
      }
      response = await doFetch(url, init);
    } catch {
      throw new RemoteStoreError(
        'Cannot reach the PaperTrack server. Check your connection.',
        null,
      );
    }
    if (response.ok) return response;
    const error = ((await response.json().catch(() => ({}))) as ErrorBody).error ?? {};
    const message = error.message ?? `The server answered ${response.status}.`;
    if (response.status === 400 && error.code === 'invalid_input') {
      // The message already lists the issues; keep it as the server wrote it.
      const issues = error.issues ?? [];
      const prefix = issues.length > 0 ? message.slice(0, message.indexOf(': ')) : message;
      throw new DomainValidationError(prefix || message, issues, error.fieldErrors ?? {});
    }
    if (response.status === 404 && error.entity && error.id) {
      throw new EntityNotFoundError(error.entity, error.id);
    }
    if (response.status === 409) throw new DomainError(message);
    if (response.status === 401) {
      throw new RemoteStoreError('Your session has ended. Sign in again.', 401);
    }
    throw new RemoteStoreError(message, response.status);
  }

  const get = async <T>(url: string): Promise<T> =>
    (await request('GET', url)).json() as Promise<T>;

  /** `undefined` when the server answers 404. */
  async function getOptional<T>(url: string): Promise<T | undefined> {
    try {
      return await get<T>(url);
    } catch (error) {
      if (error instanceof RemoteStoreError && error.status === 404) return undefined;
      throw error;
    }
  }

  const send = async (method: string, url: string, body?: unknown) => {
    await request(method, url, body);
  };

  const query = (name: string, value: string) => `?${new URLSearchParams({ [name]: value })}`;

  return {
    manuscripts: {
      list: () => get<Manuscript[]>(path('manuscripts')),
      get: (id) => getOptional<Manuscript>(path('manuscripts', id)),
      put: (manuscript) => send('PUT', path('manuscripts', manuscript.id), manuscript),
      delete: (id) => send('DELETE', path('manuscripts', id)),
    },
    submissions: {
      list: () => get<Submission[]>(path('submissions')),
      listByManuscript: (manuscriptId) =>
        get<Submission[]>(path('submissions') + query('manuscriptId', manuscriptId)),
      get: (id) => getOptional<Submission>(path('submissions', id)),
      put: (submission) => send('PUT', path('submissions', submission.id), submission),
      putTracked: (tracked) => send('POST', path('tracked'), tracked),
      delete: (id) => send('DELETE', path('submissions', id)),
    },
    events: {
      list: () => get<EditorialEvent[]>(path('events')),
      listBySubmission: (submissionId) =>
        get<EditorialEvent[]>(path('events') + query('submissionId', submissionId)),
      append: async (event) =>
        (await request('POST', path('events'), event)).json() as Promise<
          AppendResult<EditorialEvent>
        >,
      deleteManual: (id) => send('DELETE', path('events', id)),
    },
    snapshots: {
      list: () => get<TrackingSnapshot[]>(path('snapshots')),
      listBySubmission: (submissionId) =>
        get<TrackingSnapshot[]>(path('snapshots') + query('submissionId', submissionId)),
      append: (snapshot) => send('POST', path('snapshots'), snapshot),
    },
    recordObservation: async (observation) =>
      (await request('POST', path('observations'), observation)).json() as Promise<{
        insertedEvents: number;
      }>,
    exportData: () => get<PaperTrackExport>(path('export')),
    importData: async (data) => (await request('PUT', base, data)).json() as Promise<ImportSummary>,
    clear: () => send('DELETE', base),
  };
}
