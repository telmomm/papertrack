import { describe, expect, it } from 'vitest';
import {
  createSealer,
  createVault,
  generateVaultKeys,
  isSealed,
  type SealContext,
  sealedKeyId,
  VaultError,
} from './vault.ts';

const first = generateVaultKeys();
const second = generateVaultKeys();
const context: SealContext = { purpose: 'tracking-url', userId: 'user-1', recordId: 'sub-1' };
const SECRET = 'https://portal.example/?token=not-a-real-token';

describe('vault', () => {
  it('seals with the public key and opens only with the private key', () => {
    const sealed = createSealer(first.publicKeyPem).seal(SECRET, context);
    expect(sealed).not.toContain('not-a-real-token');
    expect(isSealed(sealed)).toBe(true);
    expect(sealedKeyId(sealed)).toBe(first.keyId);
    expect(createVault(first.privateKeyPem).open(sealed, context)).toBe(SECRET);
  });

  it('never seals the same value twice the same way', () => {
    const sealer = createSealer(first.publicKeyPem);
    expect(sealer.seal(SECRET, context)).not.toBe(sealer.seal(SECRET, context));
  });

  it('refuses a value moved to another purpose, user or record', () => {
    const vault = createVault(first.privateKeyPem);
    const sealed = vault.seal(SECRET, context);
    for (const other of [
      { ...context, purpose: 'portal-session' as const },
      { ...context, userId: 'user-2' },
      { ...context, recordId: 'sub-2' },
    ]) {
      expect(() => vault.open(sealed, other)).toThrow(VaultError);
    }
  });

  it('refuses tampered values and values of an unknown key', () => {
    const sealed = createSealer(first.publicKeyPem).seal(SECRET, context);
    const parts = sealed.split('.');
    const body = Buffer.from(parts[4] ?? '', 'base64url');
    body[0] = (body[0] ?? 0) ^ 1;
    parts[4] = body.toString('base64url');
    expect(() => createVault(first.privateKeyPem).open(parts.join('.'), context)).toThrow(
      VaultError,
    );
    expect(() => createVault(second.privateKeyPem).open(sealed, context)).toThrow(
      'Sealed with an unknown key',
    );
    expect(() => createVault(first.privateKeyPem).open(SECRET, context)).toThrow(
      'Not a sealed value',
    );
  });

  it('errors never include the value', () => {
    const sealed = createSealer(first.publicKeyPem).seal(SECRET, context);
    try {
      createVault(first.privateKeyPem).open(sealed, { ...context, userId: 'user-2' });
    } catch (error) {
      expect(String(error)).not.toContain('not-a-real-token');
      expect(String(error)).not.toContain(sealed);
    }
  });

  it('rotates: the newest key seals, older keys still open', () => {
    const oldSealed = createSealer(first.publicKeyPem).seal(SECRET, context);
    const rotated = createVault(`${second.privateKeyPem}\n${first.privateKeyPem}`);
    expect(rotated.keyId).toBe(second.keyId);
    expect(rotated.needsReseal(oldSealed)).toBe(true);
    expect(rotated.open(oldSealed, context)).toBe(SECRET);
    const resealed = rotated.seal(rotated.open(oldSealed, context), context);
    expect(rotated.needsReseal(resealed)).toBe(false);
    expect(createVault(second.privateKeyPem).open(resealed, context)).toBe(SECRET);
  });

  it('accepts keys made with openssl (PKCS#8 and SPKI PEM)', () => {
    expect(first.privateKeyPem).toContain('BEGIN PRIVATE KEY');
    expect(first.publicKeyPem).toContain('BEGIN PUBLIC KEY');
    expect(() => createVault('')).toThrow('No vault private key found');
  });
});
