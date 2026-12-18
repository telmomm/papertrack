import type { NewPortalAccount, PortalAccountPatch, PortalAccountView } from '@papertrack/domain';

/** A refused request, with per-field messages when the input was the problem. */
export class PortalAccountError extends Error {
  constructor(
    message: string,
    readonly fieldErrors: Readonly<Record<string, string>> = {},
  ) {
    super(message);
  }
}

const BASE = '/api/v1/portal-accounts';

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      ...init,
      credentials: 'same-origin',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
    });
  } catch {
    throw new PortalAccountError('Cannot reach the PaperTrack server.');
  }
  if (response.ok) return response;
  const body = (await response.json().catch(() => ({}))) as {
    error?: { message?: string; fieldErrors?: Record<string, string> };
  };
  throw new PortalAccountError(
    body.error?.message ?? `The server answered ${response.status}.`,
    body.error?.fieldErrors,
  );
}

export async function listPortalAccounts(): Promise<PortalAccountView[]> {
  return (await (await call('')).json()) as PortalAccountView[];
}

/** Connect an account. The password goes to the server once and is sealed there. */
export async function connectPortalAccount(input: NewPortalAccount): Promise<PortalAccountView> {
  return (await (
    await call('', { method: 'POST', body: JSON.stringify(input) })
  ).json()) as PortalAccountView;
}

export async function updatePortalAccount(
  id: string,
  patch: PortalAccountPatch,
): Promise<PortalAccountView> {
  return (await (
    await call(`/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) })
  ).json()) as PortalAccountView;
}

export async function deletePortalAccount(id: string): Promise<void> {
  await call(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Ask the server to sign in to the portal now (at most once a minute). */
export async function testPortalAccount(id: string): Promise<void> {
  await call(`/${encodeURIComponent(id)}/test`, { method: 'POST' });
}
