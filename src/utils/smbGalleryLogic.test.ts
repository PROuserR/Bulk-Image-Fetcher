import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSmb2NegotiatePacket,
  buildVirtualSmbDeviceDescriptor,
  formatSmbUncPath,
  isBlockedSmbHost,
  isValidSmbPort,
  mapSmbEntriesToGalleryItems,
  normalizeSmbShareName,
  normalizeSmbSubPath,
  parseLanSubnetCidr,
  parseSmb2DialectName,
  parseSmb2NegotiateResponse,
  parseSmbConnectionInput,
} from './smbGalleryLogic';

test('parseSmbConnectionInput parses smb:// URIs, Windows UNC paths, and host:port strings', () => {
  assert.deepEqual(parseSmbConnectionInput('smb://alex@192.168.1.50:445/Photos/2026/Summer'), {
    host: '192.168.1.50',
    port: 445,
    username: 'alex',
    share: 'Photos',
    path: '2026/Summer',
  });

  assert.deepEqual(parseSmbConnectionInput('\\\\Studio-NAS.local\\Editorial\\RAW'), {
    host: 'Studio-NAS.local',
    port: 445,
    share: 'Editorial',
    path: 'RAW',
  });

  assert.deepEqual(parseSmbConnectionInput('10.0.4.18:4445'), {
    host: '10.0.4.18',
    port: 4445,
    share: '',
    path: '',
  });
});

test('isBlockedSmbHost blocks loopback, link-local metadata, and malformed hosts while permitting LAN targets', () => {
  assert.equal(isBlockedSmbHost('localhost'), true);
  assert.equal(isBlockedSmbHost('127.0.0.1'), true);
  assert.equal(isBlockedSmbHost('169.254.169.254'), true);
  assert.equal(isBlockedSmbHost('metadata.google.internal'), true);
  assert.equal(isBlockedSmbHost('::1'), true);
  assert.equal(isBlockedSmbHost('192.168.1.1;rm -rf'), true);

  assert.equal(isBlockedSmbHost('192.168.1.42'), false);
  assert.equal(isBlockedSmbHost('10.12.0.5'), false);
  assert.equal(isBlockedSmbHost('172.20.10.4'), false);
  assert.equal(isBlockedSmbHost('Studio-NAS.local'), false);
});

test('isValidSmbPort only accepts safe SMB ports', () => {
  assert.equal(isValidSmbPort(445), true);
  assert.equal(isValidSmbPort(139), true);
  assert.equal(isValidSmbPort(4445), true);
  assert.equal(isValidSmbPort(22), false);
  assert.equal(isValidSmbPort(80), false);
  assert.equal(isValidSmbPort(5432), false);
});

test('parseLanSubnetCidr validates RFC1918 and CGNAT /24 ranges cleanly', () => {
  assert.deepEqual(parseLanSubnetCidr('192.168.1.50/24'), {
    basePrefix: '192.168.1',
    cidr: '192.168.1.0/24',
  });
  assert.deepEqual(parseLanSubnetCidr('10.20.30.1'), {
    basePrefix: '10.20.30',
    cidr: '10.20.30.0/24',
  });
  assert.equal(parseLanSubnetCidr('169.254.169.0/24'), null);
  assert.equal(parseLanSubnetCidr('8.8.8.0/24'), null);
  assert.equal(parseLanSubnetCidr('192.168.0.0/16'), null);
});

test('normalizeSmbSubPath and normalizeSmbShareName reject path traversal and bad segments', () => {
  assert.equal(normalizeSmbSubPath('\\2026//Studio/Selects/'), '2026/Studio/Selects');
  assert.equal(normalizeSmbSubPath('/'), '');
  assert.throws(() => normalizeSmbSubPath('../../etc/passwd'), /traversal/);
  assert.throws(() => normalizeSmbSubPath('photos/../secrets'), /traversal/);

  assert.equal(normalizeSmbShareName('/Photos/'), 'Photos');
  assert.throws(() => normalizeSmbShareName('Photos/Sub'), /top-level/);
  assert.throws(() => normalizeSmbShareName('..'), /top-level/);
});

test('SMB2 Negotiate packet builder and response parser decode dialects, security mode, and GUID', () => {
  const packet = buildSmb2NegotiatePacket();
  assert.equal(packet[4], 0xfe);
  assert.equal(packet[5], 0x53); // S
  assert.equal(packet[6], 0x4d); // M
  assert.equal(packet[7], 0x42); // B
  assert.equal(parseSmb2DialectName(0x0311), 'SMB 3.1.1');

  // Craft a synthetic valid SMB2 NEGOTIATE response (4 NetBIOS + 64 header + 65 body)
  const resp = new Uint8Array(4 + 64 + 65);
  const view = new DataView(resp.buffer);
  resp[3] = 64 + 65;
  resp[4] = 0xfe;
  resp[5] = 0x53;
  resp[6] = 0x4d;
  resp[7] = 0x42;
  view.setUint16(4 + 4, 64, true);
  view.setUint32(4 + 8, 0, true); // STATUS_SUCCESS
  view.setUint16(4 + 12, 0x0000, true); // SMB2 NEGOTIATE

  const body = 4 + 64;
  view.setUint16(body + 0, 65, true); // Response StructureSize
  view.setUint16(body + 2, 0x01, true); // SecurityMode: signing enabled
  view.setUint16(body + 4, 0x0311, true); // SMB 3.1.1
  view.setUint32(body + 32, 8 * 1024 * 1024, true); // MaxReadSize

  const parsed = parseSmb2NegotiateResponse(resp);
  assert.ok(parsed);
  assert.equal(parsed.dialect, 'SMB 3.1.1');
  assert.equal(parsed.dialectCode, 0x0311);
  assert.equal(parsed.signingEnabled, true);
  assert.equal(parsed.signingRequired, false);
  assert.equal(parsed.maxReadSize, 8 * 1024 * 1024);
});

test('mapSmbEntriesToGalleryItems creates credential-free proxy URLs and formatSmbUncPath renders UNC cleanly', () => {
  assert.equal(
    formatSmbUncPath('Studio-NAS.local', 'Photos', '2026/Atrium'),
    '\\\\Studio-NAS.local\\Photos\\2026\\Atrium'
  );

  const items = mapSmbEntriesToGalleryItems(
    [
      {
        relativePath: 'Portraits/painter.jpg',
        filename: 'painter.jpg',
        subfolder: 'Portraits',
        sizeBytes: 1_250_000,
        lastModified: 1730000000000,
        format: 'JPG',
      },
      {
        relativePath: 'notes.txt',
        filename: 'notes.txt',
        subfolder: 'Root',
        sizeBytes: 120,
        lastModified: 1730000000000,
        format: 'TXT',
      },
    ],
    {
      sessionId: '12345678-1234-4123-8123-123456789abc',
      share: 'Photos',
    }
  );

  assert.equal(items.length, 1);
  assert.equal(items[0].relativePath, 'Photos/Portraits/painter.jpg');
  assert.match(items[0].previewUrl, /^\/api\/smb\/file\?sessionId=12345678-/);
  assert.match(items[0].thumbnailUrl || '', /&thumb=1$/);
});

test('buildVirtualSmbDeviceDescriptor returns valid SMB 3.1.1 studio NAS descriptor and shares', () => {
  const device = buildVirtualSmbDeviceDescriptor();
  assert.equal(device.hostname, 'Studio-NAS.local');
  assert.equal(device.dialect, 'SMB 3.1.1');
  assert.equal(device.port, 445);
  assert.deepEqual(device.suggestedShares, ['Curated_Atelier', 'Editorial_Selects']);
});
