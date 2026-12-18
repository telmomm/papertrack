/** Automatic checks done by the PaperTrack server (signed in). */
export interface ServerCheck {
  supported: boolean;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  nextCheckAt: string | null;
  error: { code: string; message: string | null } | null;
}

export type CheckRequest =
  | { status: 'queued' }
  | { status: 'too_soon'; retryAt: string | null }
  | { status: 'failed'; message: string };

const path = (submissionId: string) =>
  `/api/v1/data/submissions/${encodeURIComponent(submissionId)}/check`;

export async function fetchServerCheck(submissionId: string): Promise<ServerCheck> {
  const response = await fetch(path(submissionId), {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`The server answered ${response.status}.`);
  return (await response.json()) as ServerCheck;
}

/** Ask the server to check now (at most every 10 minutes per submission). */
export async function requestServerCheck(submissionId: string): Promise<CheckRequest> {
  try {
    const response = await fetch(path(submissionId), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
    });
    if (response.ok) return { status: 'queued' };
    const body = (await response.json().catch(() => ({}))) as {
      error?: { message?: string; retryAt?: string };
    };
    if (response.status === 429)
      return { status: 'too_soon', retryAt: body.error?.retryAt ?? null };
    return { status: 'failed', message: body.error?.message ?? 'The check could not be started.' };
  } catch {
    return { status: 'failed', message: 'Cannot reach the PaperTrack server.' };
  }
}

/**
 * Wait until the server has checked (its last check time changes), polling
 * every `intervalMs` for at most `timeoutMs`. Returns the new state, or the
 * last one seen if the check is still running.
 */
export async function waitForServerCheck(
  submissionId: string,
  previous: string | null,
  { intervalMs = 2000, timeoutMs = 30_000 } = {},
): Promise<ServerCheck | null> {
  const deadline = Date.now() + timeoutMs;
  let last: ServerCheck | null = null;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
    last = await fetchServerCheck(submissionId).catch(() => last);
    if (last && last.lastCheckedAt !== previous) return last;
  }
  return last;
}
