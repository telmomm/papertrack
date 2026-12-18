import {
  constants,
  createCipheriv,
  createDecipheriv,
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
  privateDecrypt,
  publicEncrypt,
  randomBytes,
} from 'node:crypto';

/**
 * Sealed values (ADR 0002). A value is encrypted with a fresh AES-256-GCM key;
 * that key is wrapped with the vault's RSA-OAEP (SHA-256) public key. Whoever
 * holds only the public key (the api) can seal but never open; the worker
 * holds the private key.
 *
 * Format: `pt1.<keyId>.<wrapped key>.<iv>.<ciphertext + tag>` (base64url).
 * The associated data binds a value to its purpose, user and record, so a
 * sealed value copied to another row or account does not open.
 */

const VERSION = 'pt1';
const RSA_BITS = 3072;
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** What a sealed value is for; part of the associated data. */
export const SEAL_PURPOSES = ['tracking-url', 'portal-credentials', 'portal-session'] as const;
export type SealPurpose = (typeof SEAL_PURPOSES)[number];

export interface SealContext {
  purpose: SealPurpose;
  userId: string;
  /** The row the value belongs to (submission id, portal account id). */
  recordId: string;
}

/** Seals values; held by the api and the worker. */
export interface Sealer {
  /** Id of the key new values are sealed with. */
  readonly keyId: string;
  seal(plaintext: string, context: SealContext): string;
}

/** Seals and opens values; held only by the worker. */
export interface Vault extends Sealer {
  /** Throws {@link VaultError} if the value cannot be opened in this context. */
  open(sealed: string, context: SealContext): string;
  /** Whether a value was sealed with an older key and should be sealed again. */
  needsReseal(sealed: string): boolean;
}

/** A sealed value could not be opened. Never carries the value. */
export class VaultError extends Error {
  override name = 'VaultError';
}

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');
const unb64 = (text: string) => Buffer.from(text, 'base64url');

/** Short stable id of a key: hash of its public key. */
export function keyIdOf(key: KeyObject): string {
  const publicKey = key.type === 'public' ? key : createPublicKey(key);
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  return createHash('sha256').update(spki).digest('base64url').slice(0, 16);
}

/** Key id a sealed value was made with, or `null` if it is not a sealed value. */
export function sealedKeyId(sealed: string): string | null {
  const parts = sealed.split('.');
  return parts.length === 5 && parts[0] === VERSION ? (parts[1] ?? null) : null;
}

export const isSealed = (value: string) => sealedKeyId(value) !== null;

function associatedData(context: SealContext, keyId: string): Buffer {
  for (const part of [context.purpose, context.userId, context.recordId]) {
    if (part === '' || part.includes('\n')) throw new VaultError('Invalid seal context');
  }
  return Buffer.from(
    [VERSION, keyId, context.purpose, context.userId, context.recordId].join('\n'),
    'utf8',
  );
}

/** A sealer for a PEM public key (SPKI). */
export function createSealer(publicKeyPem: string): Sealer {
  const publicKey = createPublicKey(publicKeyPem);
  if (publicKey.asymmetricKeyType !== 'rsa') throw new VaultError('The vault key must be RSA');
  const keyId = keyIdOf(publicKey);

  return {
    keyId,
    seal(plaintext, context) {
      const key = randomBytes(32);
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(associatedData(context, keyId));
      const ciphertext = Buffer.concat([
        cipher.update(plaintext, 'utf8'),
        cipher.final(),
        cipher.getAuthTag(),
      ]);
      const wrapped = publicEncrypt(
        { key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
        key,
      );
      key.fill(0);
      return [VERSION, keyId, b64(wrapped), b64(iv), b64(ciphertext)].join('.');
    },
  };
}

/** Split concatenated PEM blocks. */
function pemBlocks(pem: string): string[] {
  return pem.match(/-----BEGIN [A-Z ]+-----[\s\S]+?-----END [A-Z ]+-----/g) ?? [];
}

/**
 * A vault for one or more PEM private keys (PKCS#8), newest first: new values
 * are sealed with the first; values sealed with any of them can be opened.
 * Keeping the previous key after a rotation lets old values be resealed.
 */
export function createVault(privateKeysPem: string): Vault {
  const keys = pemBlocks(privateKeysPem).map((block) => createPrivateKey(block));
  const [current] = keys;
  if (!current) throw new VaultError('No vault private key found');
  const byId = new Map(keys.map((key) => [keyIdOf(key), key]));
  const sealer = createSealer(
    createPublicKey(current).export({ type: 'spki', format: 'pem' }).toString(),
  );

  return {
    keyId: sealer.keyId,
    seal: sealer.seal,
    needsReseal: (sealed) => sealedKeyId(sealed) !== sealer.keyId,
    open(sealed, context) {
      const parts = sealed.split('.');
      const [version, keyId, wrapped, iv, body] = parts;
      if (parts.length !== 5 || version !== VERSION || !keyId || !wrapped || !iv || !body) {
        throw new VaultError('Not a sealed value');
      }
      const privateKey = byId.get(keyId);
      if (!privateKey) throw new VaultError('Sealed with an unknown key');
      try {
        const key = privateDecrypt(
          { key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
          unb64(wrapped),
        );
        const data = unb64(body);
        const decipher = createDecipheriv('aes-256-gcm', key, unb64(iv));
        decipher.setAAD(associatedData(context, keyId));
        decipher.setAuthTag(data.subarray(data.length - TAG_BYTES));
        const plaintext = Buffer.concat([
          decipher.update(data.subarray(0, data.length - TAG_BYTES)),
          decipher.final(),
        ]).toString('utf8');
        key.fill(0);
        return plaintext;
      } catch {
        throw new VaultError('The sealed value could not be opened');
      }
    },
  };
}

export interface VaultKeyPair {
  keyId: string;
  /** PKCS#8 PEM: give it only to the worker. */
  privateKeyPem: string;
  /** SPKI PEM: give it to the api. */
  publicKeyPem: string;
}

/** A new vault key pair (RSA 3072). */
export function generateVaultKeys(): VaultKeyPair {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: RSA_BITS });
  return {
    keyId: keyIdOf(publicKey),
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  };
}
