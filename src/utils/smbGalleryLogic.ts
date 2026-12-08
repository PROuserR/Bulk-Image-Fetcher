/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure TypeScript SMB2 protocol helpers, UNC/URI parsing, SSRF/path-traversal guards,
 * virtual NAS demo fixtures, and Online Gallery item mappers.
 * Zero Node-only or DOM dependencies so all functions run deterministically under `tsx --test`.
 */

import {
  buildFolderFileSignature,
  extractImageFormat,
  extractSubfolderPath,
  isSupportedGalleryImageFile,
  type FolderGalleryItem,
} from './folderGalleryLogic';

export type SmbDiscoverySource = 'tcp-445' | 'mdns' | 'netbios' | 'manual' | 'virtual-demo';

export interface SmbDiscoveredDevice {
  id: string;
  ip: string;
  hostname: string;
  netbiosName?: string;
  port: number;
  dialect: string;
  dialectCode: number;
  serverGuid?: string;
  signingEnabled: boolean;
  signingRequired: boolean;
  latencyMs: number;
  discoverySource: SmbDiscoverySource;
  suggestedShares: string[];
}

export interface SmbShareProbeResult {
  share: string;
  accessible: boolean;
  sampleImageCount: number;
  sampleFolderCount: number;
  error?: string;
}

export interface SmbRemoteImageRecord {
  relativePath: string;
  filename: string;
  subfolder: string;
  sizeBytes: number;
  lastModified: number;
  format: string;
  width?: number;
  height?: number;
}

export interface ParsedSmbInput {
  host: string;
  port: number;
  share: string;
  path: string;
  username?: string;
}

export interface Smb2NegotiateInfo {
  dialectCode: number;
  dialect: string;
  securityMode: number;
  signingEnabled: boolean;
  signingRequired: boolean;
  serverGuid: string;
  maxReadSize: number;
}

export const ALLOWED_SMB_PORTS = new Set<number>([139, 445, 1445, 4445]);

export const DEFAULT_COMMON_SMB_SHARES = [
  'Photos',
  'Pictures',
  'Images',
  'Media',
  'Camera',
  'Studio',
  'Public',
  'Shared',
  'Share',
  'Users',
  'home',
] as const;

export function isValidSmbPort(port: number): boolean {
  return Number.isInteger(port) && ALLOWED_SMB_PORTS.has(port);
}

/**
 * Validates SMB target hosts: blocks loopback (`127.x`, `localhost`, `::1`), unspecified (`0.0.0.0`, `::`),
 * link-local / cloud metadata IPs (`169.254.0.0/16`, `metadata.google.internal`), and shell characters,
 * while permitting private LAN IPs (`10.x`, `172.16-31.x`, `192.168.x`), CGNAT (`100.64-127.x`),
 * `.local` mDNS hostnames, and clean LAN hostnames.
 */
export function isBlockedSmbHost(rawHost: string): boolean {
  const host = (rawHost || '').trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host.length > 253) return true;
  if (/[\s/\\?#@'"`;|&$<>()!]/.test(host)) return true;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === 'metadata' ||
    host === 'metadata.google.internal' ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1'
  ) {
    return true;
  }

  // IPv6 link-local (fe80::/10) & loopback
  if (host.includes(':')) {
    if (host.startsWith('fe80:') || host.startsWith('::ffff:127.') || host.startsWith('::ffff:169.254.')) {
      return true;
    }
    return !/^[0-9a-f:]+$/.test(host);
  }

  // Dotted IPv4 check
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const octets = host.split('.').map((n) => Number(n));
    if (octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) return true;
    const [a, b] = octets;
    if (a === 127 || a === 0) return true; // Loopback / unspecified
    if (a === 169 && b === 254) return true; // Cloud metadata & link-local
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }

  // Reject purely numeric hosts (e.g. decimal IP tricks like 2130706433)
  if (/^\d+$/.test(host)) return true;

  // RFC hostname validation (supports mDNS `Studio-NAS.local` or NetBIOS single labels)
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/.test(host)) {
    return true;
  }

  return false;
}

/** Validates an optional `/24` IPv4 LAN CIDR for active discovery sweeps. */
export function parseLanSubnetCidr(rawCidr: string): { basePrefix: string; cidr: string } | null {
  const trimmed = (rawCidr || '').trim();
  const match = trimmed.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/);
  if (!match) return null;

  const octets = [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])];
  if (octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) return null;

  const prefixLen = match[5] ? Number(match[5]) : 24;
  if (!Number.isInteger(prefixLen) || prefixLen < 24 || prefixLen > 32) return null;

  const [a, b, c] = octets;
  if (a === 127 || a === 0 || (a === 169 && b === 254) || a >= 224) return null;

  // Confine LAN discovery sweeps strictly to private RFC1918 or CGNAT subnets
  const isPrivate =
    a === 10 ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 100 && b >= 64 && b <= 127);
  if (!isPrivate) return null;

  return {
    basePrefix: `${a}.${b}.${c}`,
    cidr: `${a}.${b}.${c}.0/24`,
  };
}

/**
 * Normalizes SMB relative subpaths and rejects traversal (`..`) or null bytes.
 */
export function normalizeSmbSubPath(rawPath: string): string {
  const cleaned = (rawPath || '').replace(/\0/g, '').trim().replace(/\\/g, '/');
  if (!cleaned || cleaned === '/') return '';

  const segments = cleaned.split('/').filter(Boolean);
  for (const seg of segments) {
    if (seg === '.' || seg === '..') {
      throw new Error('Invalid SMB path: directory traversal segments are not allowed.');
    }
    if (/[\0<>:"|?*]/.test(seg)) {
      throw new Error(`Invalid SMB path segment: ${seg}`);
    }
  }
  return segments.join('/');
}

/** Validates an SMB share name (e.g. `Photos`, `Client_Selects`). */
export function normalizeSmbShareName(rawShare: string): string {
  const share = (rawShare || '').replace(/\0/g, '').trim().replace(/^[\\/]+|[\\/]+$/g, '');
  if (!share) return '';
  if (share.includes('/') || share.includes('\\') || share === '..' || share === '.') {
    throw new Error('Share name must be a single top-level SMB share identifier.');
  }
  if (/[\0<>:"|?*]/.test(share)) {
    throw new Error(`Invalid SMB share name: ${share}`);
  }
  return share;
}

/**
 * Parses SMB URIs (`smb://user@nas.local:445/Photos/Sub`), UNC paths (`\\192.168.1.40\Photos\Sub`),
 * `//nas/share`, or bare `host[:port]` inputs.
 */
export function parseSmbConnectionInput(rawInput: string): ParsedSmbInput {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return { host: '', port: 445, share: '', path: '' };
  }

  let working = trimmed;
  let username: string | undefined;

  if (/^smb:\/\//i.test(working)) {
    working = working.slice(6);
  } else if (working.startsWith('\\\\') || working.startsWith('//')) {
    working = working.slice(2);
  }

  working = working.replace(/\\/g, '/').replace(/^\/+/, '');

  const slashIdx = working.indexOf('/');
  const authority = slashIdx === -1 ? working : working.slice(0, slashIdx);
  const remainder = slashIdx === -1 ? '' : working.slice(slashIdx + 1);

  let hostPort = authority;
  const atIdx = authority.lastIndexOf('@');
  if (atIdx !== -1) {
    const rawUser = authority.slice(0, atIdx).trim();
    username = rawUser || undefined;
    hostPort = authority.slice(atIdx + 1);
  }

  let host = hostPort;
  let port = 445;

  // Handle IPv6 `[host]:port` or `host:port`
  const bracketMatch = hostPort.match(/^\[([^\]]+)\](?::(\d+))?$/);
  if (bracketMatch) {
    host = bracketMatch[1];
    if (bracketMatch[2]) {
      const parsedPort = Number(bracketMatch[2]);
      if (Number.isInteger(parsedPort)) port = parsedPort;
    }
  } else {
    const colonParts = hostPort.split(':');
    if (colonParts.length === 2 && /^\d+$/.test(colonParts[1])) {
      host = colonParts[0];
      const parsedPort = Number(colonParts[1]);
      if (Number.isInteger(parsedPort)) port = parsedPort;
    }
  }

  const relParts = remainder.split('/').filter(Boolean);
  const share = relParts.length > 0 ? relParts[0] : '';
  const path = relParts.length > 1 ? relParts.slice(1).join('/') : '';

  return {
    host: host.trim(),
    port,
    share: share.trim(),
    path: path.trim(),
    ...(username ? { username } : {}),
  };
}

export function formatSmbUncPath(host: string, share: string, subPath = ''): string {
  const cleanHost = (host || '').trim();
  const cleanShare = (share || '').trim().replace(/^[\\/]+|[\\/]+$/g, '');
  const cleanSub = (subPath || '').trim().replace(/^[\\/]+|[\\/]+$/g, '').replace(/\//g, '\\');
  if (!cleanHost) return '';
  if (!cleanShare) return `\\\\${cleanHost}`;
  return cleanSub ? `\\\\${cleanHost}\\${cleanShare}\\${cleanSub}` : `\\\\${cleanHost}\\${cleanShare}`;
}

export function parseSmb2DialectName(dialectCode: number): string {
  switch (dialectCode) {
    case 0x0202:
      return 'SMB 2.0.2';
    case 0x0210:
      return 'SMB 2.1';
    case 0x0300:
      return 'SMB 3.0';
    case 0x0302:
      return 'SMB 3.0.2';
    case 0x0311:
      return 'SMB 3.1.1';
    case 0x02ff:
      return 'SMB 2.x';
    default:
      return `SMB (0x${dialectCode.toString(16).padStart(4, '0')})`;
  }
}

/**
 * Builds an authentic NetBIOS-framed SMB2 NEGOTIATE request packet (dialects 2.0.2 -> 3.1.1)
 * for probing live LAN SMB hosts on TCP port 445.
 */
export function buildSmb2NegotiatePacket(): Uint8Array {
  const dialects = [0x0202, 0x0210, 0x0300, 0x0302, 0x0311];
  const headerLen = 64;
  const negBodyFixed = 36;
  const smbLen = headerLen + negBodyFixed + dialects.length * 2;
  const buf = new Uint8Array(4 + smbLen);
  const view = new DataView(buf.buffer);

  // 4-byte NetBIOS Direct TCP transport length prefix (big-endian 24-bit length)
  view.setUint8(0, 0x00);
  view.setUint8(1, (smbLen >> 16) & 0xff);
  view.setUint8(2, (smbLen >> 8) & 0xff);
  view.setUint8(3, smbLen & 0xff);

  const h = 4;
  // ProtocolId: 0xFE 'S' 'M' 'B'
  buf[h + 0] = 0xfe;
  buf[h + 1] = 0x53;
  buf[h + 2] = 0x4d;
  buf[h + 3] = 0x42;
  // StructureSize = 64
  view.setUint16(h + 4, 64, true);
  // CreditCharge = 1, CreditRequest = 1
  view.setUint16(h + 6, 1, true);
  view.setUint16(h + 14, 1, true);
  // Command = 0x0000 (SMB2 NEGOTIATE) -> already 0

  // SMB2 NEGOTIATE Request Body at h + 64
  const b = h + headerLen;
  // StructureSize = 36
  view.setUint16(b + 0, 36, true);
  // DialectCount = 5
  view.setUint16(b + 2, dialects.length, true);
  // SecurityMode = 1 (Signing enabled)
  view.setUint16(b + 4, 0x01, true);
  // Capabilities = 0 (offset b+8)
  // ClientGuid = deterministic discovery probe GUID (16 bytes at b+12)
  buf.set(
    [0x46, 0x52, 0x41, 0x4d, 0x45, 0x56, 0x41, 0x55, 0x4c, 0x54, 0x53, 0x4d, 0x42, 0x32, 0x00, 0x01],
    b + 12
  );
  // Dialects list at b + 36
  dialects.forEach((d, idx) => {
    view.setUint16(b + 36 + idx * 2, d, true);
  });

  return buf;
}

/**
 * Parses an incoming NetBIOS-framed SMB2 NEGOTIATE Response buffer from port 445.
 * Returns null if the buffer is not a valid SMB2/SMB3 negotiate response.
 */
export function parseSmb2NegotiateResponse(raw: Uint8Array): Smb2NegotiateInfo | null {
  if (!raw || raw.byteLength < 4 + 64 + 64) return null;

  // Locate SMB2 magic (0xFE 'S' 'M' 'B') at offset 4 (with NetBIOS header) or offset 0
  let headerOffset = -1;
  if (raw[4] === 0xfe && raw[5] === 0x53 && raw[6] === 0x4d && raw[7] === 0x42) {
    headerOffset = 4;
  } else if (raw[0] === 0xfe && raw[1] === 0x53 && raw[2] === 0x4d && raw[3] === 0x42) {
    headerOffset = 0;
  }
  if (headerOffset === -1 || raw.byteLength < headerOffset + 64 + 64) return null;

  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const command = view.getUint16(headerOffset + 12, true);
  const status = view.getUint32(headerOffset + 8, true);
  if (command !== 0x0000 || status !== 0) return null;

  const bodyOffset = headerOffset + 64;
  const structSize = view.getUint16(bodyOffset + 0, true);
  if (structSize !== 65) return null; // MS-SMB2 Section 2.2.4: Response StructureSize MUST be 65

  const securityMode = view.getUint16(bodyOffset + 2, true);
  const dialectCode = view.getUint16(bodyOffset + 4, true);
  const maxReadSize = view.getUint32(bodyOffset + 32, true);

  // Format ServerGuid (16 bytes at bodyOffset + 8, MS little-endian GUID first 3 parts)
  const g = raw.subarray(bodyOffset + 8, bodyOffset + 24);
  const hex = (byte: number) => byte.toString(16).padStart(2, '0');
  const serverGuid = [
    `${hex(g[3])}${hex(g[2])}${hex(g[1])}${hex(g[0])}`,
    `${hex(g[5])}${hex(g[4])}`,
    `${hex(g[7])}${hex(g[6])}`,
    `${hex(g[8])}${hex(g[9])}`,
    `${hex(g[10])}${hex(g[11])}${hex(g[12])}${hex(g[13])}${hex(g[14])}${hex(g[15])}`,
  ].join('-');

  return {
    dialectCode,
    dialect: parseSmb2DialectName(dialectCode),
    securityMode,
    signingEnabled: (securityMode & 0x01) !== 0,
    signingRequired: (securityMode & 0x02) !== 0,
    serverGuid,
    maxReadSize,
  };
}

/**
 * Converts SMB file records returned from `/api/smb/browse` into Folder Gallery items
 * whose `previewUrl` streams full-resolution originals and `thumbnailUrl` streams
 * compact 640px thumbnails over the opaque server SMB session ID (zero credentials in URLs).
 */
export function mapSmbEntriesToGalleryItems(
  entries: SmbRemoteImageRecord[],
  options: {
    sessionId: string;
    share: string;
  }
): FolderGalleryItem[] {
  const { sessionId, share } = options;
  return entries
    .filter((entry) => isSupportedGalleryImageFile({ name: entry.filename }))
    .map((entry, idx) => {
      const cleanRel = entry.relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
      const fullUrl = `/api/smb/file?sessionId=${encodeURIComponent(sessionId)}&path=${encodeURIComponent(cleanRel)}`;
      const thumbUrl = `${fullUrl}&thumb=1`;
      const subfolder =
        entry.subfolder || extractSubfolderPath(`${share}/${cleanRel}`);
      const sig = buildFolderFileSignature(
        `smb://${share}/${cleanRel}`,
        entry.sizeBytes,
        entry.lastModified
      );

      return {
        id: `smb_${sessionId.slice(0, 8)}_${idx}_${entry.filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
        filename: entry.filename,
        relativePath: `${share}/${cleanRel}`,
        subfolder: subfolder || 'Root',
        previewUrl: fullUrl,
        thumbnailUrl: thumbUrl,
        fileSignature: sig,
        width: entry.width || 0,
        height: entry.height || 0,
        sizeBytes: entry.sizeBytes || 0,
        lastModified: entry.lastModified || Date.now(),
        format: entry.format || extractImageFormat(entry.filename),
        starred: false,
        rotationDeg: 0,
      };
    });
}

export interface VirtualSmbDemoBundle {
  device: SmbDiscoveredDevice;
  shares: SmbShareProbeResult[];
  itemsByShare: Record<string, FolderGalleryItem[]>;
}

/**
 * Pure descriptor for the virtual NAS host; image items are hydrated on the client
 * in `smbDemoFixture.ts` using bundled exhibition assets.
 */
export function buildVirtualSmbDeviceDescriptor(): SmbDiscoveredDevice {
  return {
    id: 'virtual-studio-nas',
    ip: '192.168.1.42',
    hostname: 'Studio-NAS.local',
    netbiosName: 'STUDIO-NAS',
    port: 445,
    dialect: 'SMB 3.1.1',
    dialectCode: 0x0311,
    serverGuid: '4f72616e-6765-4e41-5330-313932313638',
    signingEnabled: true,
    signingRequired: false,
    latencyMs: 6,
    discoverySource: 'virtual-demo',
    suggestedShares: ['Curated_Atelier', 'Editorial_Selects'],
  };
}
