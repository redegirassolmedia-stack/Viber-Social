import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTotpCode,
  extractHashtags,
  extractMentions,
  generateTotpSecret,
  hashPassword,
  hashToken,
  isSafeHttpUrl,
  verifyPassword,
  verifyTotpCode,
} from '../server/crypto.ts';
import { resolveSafeUploadPath } from '../server/uploads.ts';

test('scrypt password hashing verifies correct password and rejects wrong password', () => {
  const hash = hashPassword('SegredoSeguro#2026');
  assert.ok(hash.startsWith('scrypt$'));
  assert.equal(verifyPassword('SegredoSeguro#2026', hash), true);
  assert.equal(verifyPassword('PalavraErrada', hash), false);
});

test('SHA-256 token hashing is deterministic and never exposes raw token', () => {
  const raw = 'token_exemplo_123456';
  const hashed = hashToken(raw);
  assert.notEqual(hashed, raw);
  assert.equal(hashed.length, 64);
  assert.equal(hashed, hashToken(raw));
});

test('RFC 6238 TOTP 2FA verifies current code and rejects invalid code', () => {
  const secret = generateTotpSecret();
  const code = computeTotpCode(secret, 0);
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotpCode(secret, code), true);
  assert.equal(verifyTotpCode(secret, '000000'), code === '000000');
});

test('URL validation blocks javascript: and data: schemes', () => {
  assert.equal(isSafeHttpUrl('https://exemplo.pt/artigo'), true);
  assert.equal(isSafeHttpUrl('http://exemplo.pt'), true);
  assert.equal(isSafeHttpUrl('/api/uploads/abc.png'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
});

test('Upload path resolver blocks path traversal attempts', () => {
  assert.equal(resolveSafeUploadPath('../package.json'), null);
  assert.equal(resolveSafeUploadPath('../../etc/passwd'), null);
  assert.equal(resolveSafeUploadPath('/etc/passwd'), null);
  assert.ok(resolveSafeUploadPath('123e4567-e89b-12d3-a456-426614174000.png'));
});

test('Hashtag and mention extraction supports Portuguese characters', () => {
  assert.deepEqual(extractHashtags('Olá #arquitetura e #Lisboa! #arquitetura'), [
    'arquitetura',
    'lisboa',
  ]);
  assert.deepEqual(extractMentions('Debate com @sofia.mendes e @tiago.ferreira'), [
    'sofia.mendes',
    'tiago.ferreira',
  ]);
});
