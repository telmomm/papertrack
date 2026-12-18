import { z } from 'zod';

/** ORCID iD: four groups of four digits, the last character may be X. */
export const ORCID_ID = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;

export interface OrcidIdentity {
  orcid: string;
  /** Name as published in the ORCID record; null when private or empty. */
  name: string | null;
}

export interface OrcidClient {
  /** Where to send the browser to sign in. */
  authorizeUrl(state: string): string;
  /** Exchange the authorization code for the user's ORCID iD and name. */
  exchangeCode(code: string): Promise<OrcidIdentity>;
}

const TokenResponse = z.object({
  orcid: z.string().regex(ORCID_ID),
  name: z.string().nullish(),
});

/**
 * ORCID OAuth 2.0 with the `/authenticate` scope: it only proves who the user
 * is. The access token is not kept; PaperTrack never reads or writes the
 * ORCID record.
 */
export function createOrcidClient(options: {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  fetch?: typeof fetch;
}): OrcidClient {
  const doFetch = options.fetch ?? fetch;
  const base = options.baseUrl.replace(/\/+$/, '');
  return {
    authorizeUrl(state) {
      const url = new URL(`${base}/oauth/authorize`);
      url.search = new URLSearchParams({
        client_id: options.clientId,
        response_type: 'code',
        scope: '/authenticate',
        redirect_uri: options.redirectUri,
        state,
      }).toString();
      return url.toString();
    },

    async exchangeCode(code) {
      const response = await doFetch(`${base}/oauth/token`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          client_id: options.clientId,
          client_secret: options.clientSecret,
          grant_type: 'authorization_code',
          code,
          redirect_uri: options.redirectUri,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`ORCID token endpoint answered ${response.status}`);
      const parsed = TokenResponse.safeParse(await response.json());
      if (!parsed.success) throw new Error('Unexpected ORCID token response');
      const name = parsed.data.name?.trim();
      return { orcid: parsed.data.orcid, name: name ? name : null };
    },
  };
}
