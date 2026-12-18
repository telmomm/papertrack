import {
  type PortalConnector,
  type PortalCredentials,
  PortalSignInError,
} from '@papertrack/connector-core';
import type { PortalAccountsStore } from '@papertrack/db';
import { ATTENTION_MESSAGES, type AttentionReason } from '@papertrack/domain';
import type { SealContext, Vault } from '@papertrack/vault';
import { z } from 'zod';

export const PortalTestJobSchema = z.object({
  userId: z.uuid(),
  accountId: z.uuid(),
});
export type PortalTestJob = z.infer<typeof PortalTestJobSchema>;

export interface PortalDependencies {
  accounts: PortalAccountsStore;
  vault: Vault;
  connectors: readonly PortalConnector[];
  now(): Date;
}

export type PortalTestRun = 'connected' | 'needs_attention' | 'failed' | 'unavailable' | 'gone';

const CredentialsSchema = z.object({ username: z.string(), password: z.string() });

/** One job per account at a time (queue policy `exclusive`). */
export const portalTestJobKey = (job: PortalTestJob) => `${job.userId}/${job.accountId}`;

/**
 * Sign in to a portal account and record the outcome: connected, or what the
 * user must fix. Credentials are opened only here, only for the sign-in, and
 * never logged or stored in clear.
 */
export async function testPortalAccount(
  deps: PortalDependencies,
  job: PortalTestJob,
): Promise<PortalTestRun> {
  const account = await deps.accounts.get(job.userId, job.accountId);
  const secrets = await deps.accounts.secrets(job.userId, job.accountId);
  if (!account || !secrets) return 'gone';
  const connector = deps.connectors.find((c) => c.portalId === account.portalId);
  if (!connector) return 'unavailable';

  const context = (purpose: SealContext['purpose']): SealContext => ({
    purpose,
    userId: job.userId,
    recordId: job.accountId,
  });
  const record = (outcome: Parameters<PortalAccountsStore['recordSignIn']>[3]) =>
    deps.accounts.recordSignIn(job.userId, job.accountId, secrets.credentialsSealed, outcome);

  let credentials: PortalCredentials;
  try {
    credentials = CredentialsSchema.parse(
      JSON.parse(deps.vault.open(secrets.credentialsSealed, context('portal-credentials'))),
    );
  } catch {
    await record({
      status: 'needs_attention',
      attentionReason: 'wrong_password',
      statusMessage: 'The stored credentials cannot be read. Enter them again.',
      sessionSealed: null,
    });
    return 'needs_attention';
  }
  let session: string | null = null;
  if (secrets.sessionSealed) {
    try {
      session = deps.vault.open(secrets.sessionSealed, context('portal-session'));
    } catch {
      session = null;
    }
  }

  try {
    const result = await connector.signIn(
      { siteUrl: account.siteUrl, credentials, session },
      { now: deps.now },
    );
    await record({
      status: 'connected',
      attentionReason: null,
      statusMessage: null,
      lastVerifiedAt: deps.now().toISOString(),
      sessionSealed:
        result.session === null ? null : deps.vault.seal(result.session, context('portal-session')),
    });
    return 'connected';
  } catch (error) {
    if (error instanceof PortalSignInError && error.needsAttention) {
      const reason = error.code as AttentionReason;
      await record({
        status: 'needs_attention',
        attentionReason: reason,
        statusMessage: ATTENTION_MESSAGES[reason],
        sessionSealed: null,
      });
      return 'needs_attention';
    }
    // Temporary or unknown: keep the status, say what happened.
    await record({
      status: account.status,
      attentionReason: account.attentionReason,
      statusMessage:
        error instanceof PortalSignInError
          ? error.message
          : 'The portal could not be reached or answered unexpectedly. Try again later.',
    });
    if (!(error instanceof PortalSignInError)) throw error;
    return 'failed';
  }
}
