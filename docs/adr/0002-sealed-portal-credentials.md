# ADR 0002 — Portal credentials sealed with a public key; only the worker decrypts

- **Status:** accepted (December 2026), implemented in Milestone S5 (`packages/vault`)

## Context

To read portals that require signing in, the server stores users' portal credentials and session
cookies. The `api` container receives Internet traffic; the `worker` does not. A leak of the
database, of a backup, or a compromise of `api` must not reveal credentials.

## Decision

- An RSA-OAEP (SHA-256) key pair is generated at installation.
- `api` holds only the **public key**: it seals credentials when the user submits them and can
  never open them.
- `worker` holds the **private key** (Docker secret) and is the only process that opens them.
- Each value is encrypted with a fresh AES-256-GCM key (envelope encryption); the AES key is
  wrapped with the public key. Associated data binds a sealed value to its purpose, user and
  record, so it cannot be moved to another account.
- Sealed values carry a key id, to allow rotation.
- The same applies to stored portal sessions (cookies) and to personal tracking links.
- Credentials are write-only through the API, never logged, and deleted with the portal account
  or the user account.

## Consequences

- Database dumps and backups contain no usable credentials without the private key, which is not
  stored in the database or in backups.
- Losing the private key means users must reconnect their portal accounts (no other data loss).
- The private key must be backed up separately and securely by the operator.
