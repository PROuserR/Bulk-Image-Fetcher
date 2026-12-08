import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertValidSmbTarget,
  cleanupExpiredSmbSessions,
  createOrUpdateSmbSession,
  deleteSmbSession,
  detectLocalLanInterfaces,
  formatFriendlySmbError,
  getSmbSession,
  readSmbShareImage,
} from './smbService.ts';

test('assertValidSmbTarget enforces SMB host and port boundaries against SSRF', () => {
  assert.deepEqual(assertValidSmbTarget('192.168.1.40', 445), {
    host: '192.168.1.40',
    port: 445,
  });
  assert.throws(() => assertValidSmbTarget('127.0.0.1', 445), /Invalid or restricted SMB host/);
  assert.throws(() => assertValidSmbTarget('169.254.169.254', 445), /Invalid or restricted SMB host/);
  assert.throws(() => assertValidSmbTarget('192.168.1.40', 22), /Unsupported SMB port/);
});

test('SMB session vault stores credentials server-side by UUID and cleans up cleanly', () => {
  const id = createOrUpdateSmbSession({
    host: '192.168.1.40',
    port: 445,
    domain: '',
    username: 'studio',
    password: 'secret-value',
    share: 'Photos',
  });

  assert.match(id, /^[0-9a-f-]{36}$/i);
  const fetched = getSmbSession(id);
  assert.ok(fetched);
  assert.equal(fetched.host, '192.168.1.40');
  assert.equal(fetched.share, 'Photos');
  assert.equal(getSmbSession('not-a-uuid'), null);

  assert.equal(deleteSmbSession(id), true);
  assert.equal(getSmbSession(id), null);
  cleanupExpiredSmbSessions();
});

test('readSmbShareImage rejects expired sessions and non-image paths strictly', async () => {
  await assert.rejects(
    () =>
      readSmbShareImage({
        sessionId: '00000000-0000-4000-8000-000000000000',
        relativePath: 'photo.jpg',
      }),
    /expired or is invalid/
  );

  const id = createOrUpdateSmbSession({
    host: '192.168.1.40',
    port: 445,
    domain: '',
    username: 'guest',
    password: '',
    share: 'Photos',
  });

  try {
    await assert.rejects(
      () =>
        readSmbShareImage({
          sessionId: id,
          relativePath: '../secret.txt',
        }),
      /traversal|Unsupported/
    );
    await assert.rejects(
      () =>
        readSmbShareImage({
          sessionId: id,
          relativePath: 'config/.env',
        }),
      /Unsupported/
    );
  } finally {
    deleteSmbSession(id);
  }
});

test('detectLocalLanInterfaces returns array and formatFriendlySmbError translates NTSTATUS codes', () => {
  const ifaces = detectLocalLanInterfaces();
  assert.ok(Array.isArray(ifaces));
  assert.match(
    formatFriendlySmbError({ code: 'STATUS_LOGON_FAILURE' }),
    /Authentication failed/
  );
  assert.match(
    formatFriendlySmbError({ code: 'STATUS_BAD_NETWORK_NAME' }),
    /SMB share not found/
  );
});
