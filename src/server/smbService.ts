/**
 * @module smbService
 * Server-side SMB2/SMB3 LAN device discovery (TCP 445 Negotiate + mDNS `_smb._tcp.local`),
 * common share probing, authenticated directory image discovery, and ephemeral session streaming.
 */
import os from 'os';
import net from 'net';
import dgram from 'dgram';
import dns from 'dns';
import crypto from 'crypto';
import path from 'path';
import sharp from 'sharp';
import pLimit from 'p-limit';
import smb2 from '@miguel-cagide/smb2';
import {
  DEFAULT_COMMON_SMB_SHARES,
  buildSmb2NegotiatePacket,
  isBlockedSmbHost,
  isValidSmbPort,
  normalizeSmbShareName,
  normalizeSmbSubPath,
  parseLanSubnetCidr,
  parseSmb2NegotiateResponse,
  type SmbDiscoveredDevice,
  type SmbRemoteImageRecord,
  type SmbShareProbeResult,
} from '../utils/smbGalleryLogic.ts';
import {
  extractImageFormat,
  isSupportedGalleryImageFile,
} from '../utils/folderGalleryLogic.ts';

export interface LanInterfaceSummary {
  name: string;
  ip: string;
  cidr: string;
  basePrefix: string;
}

export interface SmbStoredSession {
  id: string;
  host: string;
  port: number;
  domain: string;
  username: string;
  password: string;
  share: string;
  createdAt: number;
  lastUsedAt: number;
}

export interface SmbDiscoveryResult {
  interfaces: LanInterfaceSummary[];
  scannedSubnets: string[];
  scannedHostCount: number;
  durationMs: number;
  devices: SmbDiscoveredDevice[];
}

export interface SmbBrowseResult {
  sessionId: string;
  host: string;
  port: number;
  share: string;
  subPath: string;
  scannedDirs: number;
  truncated: boolean;
  items: SmbRemoteImageRecord[];
}

const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes sliding idle expiration
const MAX_SESSIONS = 64;
const MAX_SMB_READ_BYTES = 48 * 1024 * 1024; // 48 MB single-image cap
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const IGNORED_SMB_DIR_NAMES = new Set([
  '.',
  '..',
  '@eaDir',
  '$RECYCLE.BIN',
  'System Volume Information',
  '#recycle',
  '.Trashes',
  '.TemporaryItems',
  '.Spotlight-V100',
  'node_modules',
  '.git',
]);

type GlobalSmbSessionStore = typeof globalThis & {
  __framevaultSmbSessions?: Map<string, SmbStoredSession>;
};

function getSessionStore(): Map<string, SmbStoredSession> {
  const g = globalThis as GlobalSmbSessionStore;
  if (!g.__framevaultSmbSessions) {
    g.__framevaultSmbSessions = new Map();
  }
  return g.__framevaultSmbSessions;
}

export function cleanupExpiredSmbSessions(now = Date.now()): void {
  const store = getSessionStore();
  for (const [id, session] of store.entries()) {
    if (now - session.lastUsedAt > SESSION_TTL_MS) {
      store.delete(id);
    }
  }
  while (store.size > MAX_SESSIONS) {
    const oldest = store.keys().next().value;
    if (!oldest) break;
    store.delete(oldest);
  }
}

export function createOrUpdateSmbSession(params: {
  sessionId?: string;
  host: string;
  port: number;
  domain: string;
  username: string;
  password: string;
  share: string;
}): string {
  cleanupExpiredSmbSessions();
  const store = getSessionStore();
  const now = Date.now();
  const id =
    params.sessionId && UUID_RE.test(params.sessionId)
      ? params.sessionId
      : crypto.randomUUID();

  // Refresh LRU recency cleanly
  store.delete(id);
  store.set(id, {
    id,
    host: params.host,
    port: params.port,
    domain: params.domain,
    username: params.username,
    password: params.password,
    share: params.share,
    createdAt: now,
    lastUsedAt: now,
  });
  cleanupExpiredSmbSessions(now);
  return id;
}

export function getSmbSession(sessionId: string): SmbStoredSession | null {
  if (!sessionId || !UUID_RE.test(sessionId)) return null;
  cleanupExpiredSmbSessions();
  const store = getSessionStore();
  const found = store.get(sessionId);
  if (!found) return null;
  found.lastUsedAt = Date.now();
  store.delete(sessionId);
  store.set(sessionId, found);
  return found;
}

export function deleteSmbSession(sessionId: string): boolean {
  if (!sessionId || !UUID_RE.test(sessionId)) return false;
  return getSessionStore().delete(sessionId);
}

/** Validates SMB host & port and throws descriptive client-safe error on SSRF/bad input. */
export function assertValidSmbTarget(host: string, port = 445): { host: string; port: number } {
  const cleanHost = (host || '').trim().replace(/^\[|\]$/g, '');
  if (!cleanHost || isBlockedSmbHost(cleanHost)) {
    throw new Error(
      'Invalid or restricted SMB host address. Provide a valid LAN IP (e.g. 192.168.1.50) or device hostname (e.g. Studio-NAS.local).'
    );
  }
  const numericPort = Number(port || 445);
  if (!isValidSmbPort(numericPort)) {
    throw new Error('Unsupported SMB port. Allowed SMB ports are 445, 139, 1445, or 4445.');
  }
  return { host: cleanHost, port: numericPort };
}

/** Detects active non-internal LAN IPv4 interfaces on this host. */
export function detectLocalLanInterfaces(): LanInterfaceSummary[] {
  const rawIfaces = os.networkInterfaces();
  const results: LanInterfaceSummary[] = [];
  const seenCidrs = new Set<string>();

  for (const [name, list] of Object.entries(rawIfaces)) {
    if (!list) continue;
    for (const addr of list) {
      if (addr.internal || addr.family !== 'IPv4') continue;
      const parsed = parseLanSubnetCidr(addr.address);
      if (!parsed) continue;
      if (seenCidrs.has(parsed.cidr)) continue;
      seenCidrs.add(parsed.cidr);
      results.push({
        name,
        ip: addr.address,
        cidr: parsed.cidr,
        basePrefix: parsed.basePrefix,
      });
    }
  }
  return results;
}

async function resolveReverseHostname(ip: string): Promise<string> {
  if (!net.isIP(ip)) return ip;
  try {
    const names = await Promise.race([
      dns.promises.reverse(ip),
      new Promise<string[]>((resolve) => setTimeout(() => resolve([]), 300)),
    ]);
    const clean = names?.[0]?.replace(/\.$/, '').trim();
    return clean || ip;
  } catch {
    return ip;
  }
}

/**
 * Sends a single SMB2 NEGOTIATE frame over TCP to verify whether `host:port` speaks SMB2/SMB3.
 */
export async function probeSmb2Host(
  host: string,
  port = 445,
  timeoutMs = 320,
  discoverySource: SmbDiscoveredDevice['discoverySource'] = 'tcp-445'
): Promise<SmbDiscoveredDevice | null> {
  if (isBlockedSmbHost(host) || !isValidSmbPort(port)) return null;

  const startedAt = Date.now();
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const chunks: Buffer[] = [];
    let settled = false;

    const finish = (device: SmbDiscoveredDevice | null) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      resolve(device);
    };

    const timer = setTimeout(() => finish(null), Math.max(150, timeoutMs));

    socket.once('error', () => {
      clearTimeout(timer);
      finish(null);
    });

    socket.once('connect', () => {
      try {
        socket.write(Buffer.from(buildSmb2NegotiatePacket()));
      } catch {
        clearTimeout(timer);
        finish(null);
      }
    });

    socket.on('data', async (chunk: Buffer) => {
      chunks.push(chunk);
      const combined = Buffer.concat(chunks);
      const parsed = parseSmb2NegotiateResponse(combined);
      if (parsed) {
        clearTimeout(timer);
        const latencyMs = Math.max(1, Date.now() - startedAt);
        const hostname = await resolveReverseHostname(host);
        finish({
          id: `smb_${host}_${port}`,
          ip: net.isIP(host) ? host : '',
          hostname,
          port,
          dialect: parsed.dialect,
          dialectCode: parsed.dialectCode,
          serverGuid: parsed.serverGuid,
          signingEnabled: parsed.signingEnabled,
          signingRequired: parsed.signingRequired,
          latencyMs,
          discoverySource,
          suggestedShares: [...DEFAULT_COMMON_SMB_SHARES.slice(0, 5)],
        });
      }
    });

    socket.once('close', () => {
      clearTimeout(timer);
      finish(null);
    });

    socket.connect(port, host);
  });
}

/**
 * Best-effort multicast DNS PTR query for `_smb._tcp.local` responders on the local network.
 * Gracefully resolves `[]` if multicast UDP is blocked by container firewall rules.
 */
async function scanMdNsSmbResponders(timeoutMs = 550): Promise<Map<string, string>> {
  const discoveredNamesByIp = new Map<string, string>();
  return new Promise((resolve) => {
    let socket: dgram.Socket;
    try {
      socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    } catch {
      resolve(discoveredNamesByIp);
      return;
    }

    const timer = setTimeout(() => {
      try {
        socket.close();
      } catch {
        // ignore
      }
      resolve(discoveredNamesByIp);
    }, timeoutMs);

    socket.once('error', () => {
      clearTimeout(timer);
      try {
        socket.close();
      } catch {
        // ignore
      }
      resolve(discoveredNamesByIp);
    });

    socket.on('message', (msg, rinfo) => {
      if (!rinfo?.address || isBlockedSmbHost(rinfo.address)) return;
      // Extract readable `.local` label if present in DNS response ASCII payload
      const text = msg.toString('latin1');
      const localMatch = text.match(/([A-Za-z0-9][A-Za-z0-9-]{1,48})\x05local/);
      if (localMatch && localMatch[1]) {
        discoveredNamesByIp.set(rinfo.address, `${localMatch[1]}.local`);
      } else if (!discoveredNamesByIp.has(rinfo.address)) {
        discoveredNamesByIp.set(rinfo.address, rinfo.address);
      }
    });

    // Craft DNS standard query for `_smb._tcp.local` PTR (Type 12, Class IN 1)
    const query = Buffer.from([
      0x00, 0x00, // Transaction ID
      0x00, 0x00, // Standard query
      0x00, 0x01, // Questions: 1
      0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
      0x04, 0x5f, 0x73, 0x6d, 0x62, // _smb
      0x04, 0x5f, 0x74, 0x63, 0x70, // _tcp
      0x05, 0x6c, 0x6f, 0x63, 0x61, 0x6c, // local
      0x00,
      0x00, 0x0c, // Type PTR
      0x00, 0x01, // Class IN
    ]);

    socket.bind(0, () => {
      try {
        socket.send(query, 0, query.length, 5353, '224.0.0.251');
      } catch {
        clearTimeout(timer);
        try {
          socket.close();
        } catch {
          // ignore
        }
        resolve(discoveredNamesByIp);
      }
    });
  });
}

/**
 * Discovers live SMB2/SMB3 devices across local LAN `/24` interfaces (or probes an explicit target host).
 */
export async function discoverLanSmbDevices(options?: {
  subnetCidr?: string;
  targetHost?: string;
  port?: number;
}): Promise<SmbDiscoveryResult> {
  const startedAt = Date.now();
  const interfaces = detectLocalLanInterfaces();
  const port = Number(options?.port || 445);

  if (options?.targetHost && options.targetHost.trim()) {
    const validated = assertValidSmbTarget(options.targetHost, port);
    const probed = await probeSmb2Host(validated.host, validated.port, 1200, 'manual');
    return {
      interfaces,
      scannedSubnets: [],
      scannedHostCount: 1,
      durationMs: Math.max(1, Date.now() - startedAt),
      devices: probed ? [probed] : [],
    };
  }

  const targetSubnets: LanInterfaceSummary[] = [];
  if (options?.subnetCidr && options.subnetCidr.trim()) {
    const parsed = parseLanSubnetCidr(options.subnetCidr);
    if (!parsed) {
      throw new Error(
        'Invalid subnet CIDR. Enter a private IPv4 /24 range such as 192.168.1.0/24 or 10.0.0.0/24.'
      );
    }
    targetSubnets.push({
      name: 'custom',
      ip: '',
      cidr: parsed.cidr,
      basePrefix: parsed.basePrefix,
    });
  } else {
    targetSubnets.push(...interfaces.slice(0, 2)); // Scan up to 2 primary LAN interfaces to bound runtime
  }

  const mdnsPromise = scanMdNsSmbResponders(500);
  const candidateIps: string[] = [];

  for (const sub of targetSubnets) {
    for (let hostOctet = 1; hostOctet <= 254; hostOctet++) {
      const ip = `${sub.basePrefix}.${hostOctet}`;
      if (sub.ip && ip === sub.ip) continue;
      candidateIps.push(ip);
    }
  }

  const limit = pLimit(48);
  const probes = await Promise.all(
    candidateIps.map((ip) => limit(() => probeSmb2Host(ip, 445, 240, 'tcp-445')))
  );
  const mdnsNames = await mdnsPromise;

  const deviceByKey = new Map<string, SmbDiscoveredDevice>();
  for (const dev of probes) {
    if (!dev) continue;
    const mdnsName = mdnsNames.get(dev.ip);
    if (mdnsName && mdnsName !== dev.ip) {
      dev.hostname = mdnsName;
      dev.discoverySource = 'mdns';
    }
    deviceByKey.set(`${dev.ip}:${dev.port}`, dev);
  }

  // Also check any mDNS responder IP that was outside scanned subnets (if private LAN)
  for (const [ip, mdnsHost] of mdnsNames.entries()) {
    const key = `${ip}:445`;
    if (deviceByKey.has(key) || isBlockedSmbHost(ip)) continue;
    const extra = await probeSmb2Host(ip, 445, 350, 'mdns');
    if (extra) {
      if (mdnsHost && mdnsHost !== ip) extra.hostname = mdnsHost;
      deviceByKey.set(key, extra);
    }
  }

  const devices = Array.from(deviceByKey.values()).sort((a, b) =>
    (a.hostname || a.ip).localeCompare(b.hostname || b.ip, undefined, { numeric: true })
  );

  return {
    interfaces,
    scannedSubnets: targetSubnets.map((s) => s.cidr),
    scannedHostCount: candidateIps.length,
    durationMs: Math.max(1, Date.now() - startedAt),
    devices,
  };
}

export function formatFriendlySmbError(err: unknown): string {
  if (!err) return 'SMB request failed.';
  const e = err as { code?: string; message?: string; description?: string };
  const code = e.code || '';
  if (code === 'STATUS_LOGON_FAILURE') {
    return 'Authentication failed (STATUS_LOGON_FAILURE). Verify username, password, or leave guest credentials if public sharing is enabled.';
  }
  if (code === 'STATUS_BAD_NETWORK_NAME') {
    return 'SMB share not found on device (STATUS_BAD_NETWORK_NAME). Verify share spelling or probe common shares.';
  }
  if (code === 'STATUS_ACCESS_DENIED') {
    return 'Permission denied for this SMB share or directory (STATUS_ACCESS_DENIED).';
  }
  if (code === 'STATUS_OBJECT_NAME_NOT_FOUND' || code === 'STATUS_OBJECT_PATH_NOT_FOUND') {
    return 'Requested SMB folder or image path was not found on the share.';
  }
  const raw = e.message || String(err);
  if (/ECONNREFUSED/i.test(raw)) {
    return 'Connection refused on SMB port. Confirm file sharing (SMB) is enabled on the target device.';
  }
  if (/ETIMEDOUT|timeout/i.test(raw)) {
    return 'Connection timed out reaching SMB host. Confirm both devices share the same network or VPN.';
  }
  return e.description || raw || 'SMB operation failed.';
}

async function createConnectedSmbClient(creds: {
  host: string;
  port: number;
  domain: string;
  username: string;
  password: string;
}) {
  const client = new smb2.Client(creds.host, {
    port: creds.port,
    connectTimeout: 5500,
    requestTimeout: 12000,
    readableErrors: true,
  });

  try {
    const session = await client.authenticate({
      domain: creds.domain || '',
      username: creds.username || 'guest',
      password: creds.password || '',
    });
    return { client, session };
  } catch (err) {
    try {
      await client.close();
    } catch {
      // ignore
    }
    throw err;
  }
}

/**
 * Probes a list of candidate SMB share names on a host to see which shares are mounted & readable.
 */
export async function probeSmbShares(params: {
  host: string;
  port?: number;
  domain?: string;
  username?: string;
  password?: string;
  candidateShares?: string[];
}): Promise<SmbShareProbeResult[]> {
  const { host, port } = assertValidSmbTarget(params.host, params.port ?? 445);
  const candidates = Array.from(
    new Set(
      (params.candidateShares && params.candidateShares.length > 0
        ? params.candidateShares
        : [...DEFAULT_COMMON_SMB_SHARES]
      )
        .map((s) => {
          try {
            return normalizeSmbShareName(s);
          } catch {
            return '';
          }
        })
        .filter(Boolean)
    )
  ).slice(0, 20);

  const { client, session } = await createConnectedSmbClient({
    host,
    port,
    domain: (params.domain || '').trim(),
    username: (params.username || '').trim() || 'guest',
    password: params.password || '',
  });

  const results: SmbShareProbeResult[] = [];
  try {
    for (const shareName of candidates) {
      try {
        const tree = await session.connectTree(shareName);
        const entries = await tree.readDirectory('');
        let imageCount = 0;
        let folderCount = 0;
        for (const entry of entries) {
          if (IGNORED_SMB_DIR_NAMES.has(entry.filename) || entry.filename.startsWith('.')) continue;
          if (entry.type === 'Directory') folderCount++;
          else if (isSupportedGalleryImageFile({ name: entry.filename })) imageCount++;
        }
        try {
          await tree.disconnect();
        } catch {
          // ignore
        }
        results.push({
          share: shareName,
          accessible: true,
          sampleImageCount: imageCount,
          sampleFolderCount: folderCount,
        });
      } catch (err) {
        results.push({
          share: shareName,
          accessible: false,
          sampleImageCount: 0,
          sampleFolderCount: 0,
          error: formatFriendlySmbError(err),
        });
      }
    }
  } finally {
    try {
      await client.close();
    } catch {
      // ignore
    }
  }

  return results;
}

/**
 * Connects to an SMB2/SMB3 share, walks image directories safely, and returns gallery metadata
 * paired with an opaque ephemeral `sessionId` for credential-free streaming.
 */
export async function browseSmbShareImages(params: {
  sessionId?: string;
  host?: string;
  port?: number;
  share?: string;
  subPath?: string;
  domain?: string;
  username?: string;
  password?: string;
  recursive?: boolean;
  maxImages?: number;
}): Promise<SmbBrowseResult> {
  const existing = params.sessionId ? getSmbSession(params.sessionId) : null;
  const rawHost = (params.host || existing?.host || '').trim();
  const rawPort = Number(params.port || existing?.port || 445);
  const { host, port } = assertValidSmbTarget(rawHost, rawPort);

  const share = normalizeSmbShareName(params.share || existing?.share || '');
  if (!share) {
    throw new Error('SMB Share name is required (for example: Photos, Pictures, or Shared).');
  }

  const subPath = normalizeSmbSubPath(params.subPath || '');
  const domain = (params.domain ?? existing?.domain ?? '').trim();
  const username = (params.username ?? existing?.username ?? '').trim() || 'guest';
  const password = params.password !== undefined ? params.password : existing?.password || '';

  const recursive = params.recursive ?? true;
  const maxImages = Math.max(1, Math.min(800, Number(params.maxImages || 300)));

  const { client, session } = await createConnectedSmbClient({
    host,
    port,
    domain,
    username,
    password,
  });

  const collected: SmbRemoteImageRecord[] = [];
  let scannedDirs = 0;
  let truncated = false;
  const MAX_DIRS = 120;

  try {
    const tree = await session.connectTree(share);

    const walkDir = async (currentRelPath: string) => {
      if (collected.length >= maxImages || scannedDirs >= MAX_DIRS) {
        truncated = true;
        return;
      }
      scannedDirs++;
      const smbDirArg = currentRelPath ? currentRelPath.replace(/\//g, '\\') : '';
      const entries = await tree.readDirectory(smbDirArg);
      entries.sort((a, b) =>
        a.filename.localeCompare(b.filename, undefined, { numeric: true, sensitivity: 'base' })
      );

      const childDirs: string[] = [];

      for (const entry of entries) {
        if (!entry.filename || IGNORED_SMB_DIR_NAMES.has(entry.filename) || entry.filename.startsWith('.')) {
          continue;
        }
        const relEntryPath = currentRelPath
          ? `${currentRelPath}/${entry.filename}`
          : entry.filename;

        if (entry.type === 'Directory') {
          if (recursive) {
            childDirs.push(relEntryPath);
          }
          continue;
        }

        if (!isSupportedGalleryImageFile({ name: entry.filename })) continue;
        if (collected.length >= maxImages) {
          truncated = true;
          break;
        }

        const slashIdx = relEntryPath.lastIndexOf('/');
        const subfolder = slashIdx > 0 ? relEntryPath.slice(0, slashIdx) : 'Root';

        collected.push({
          relativePath: relEntryPath,
          filename: entry.filename,
          subfolder,
          sizeBytes: Number(entry.fileSize || 0),
          lastModified:
            entry.lastWriteTime instanceof Date ? entry.lastWriteTime.getTime() : Date.now(),
          format: extractImageFormat(entry.filename),
        });
      }

      for (const childDir of childDirs) {
        if (collected.length >= maxImages || scannedDirs >= MAX_DIRS) {
          truncated = true;
          break;
        }
        try {
          await walkDir(childDir);
        } catch {
          // Skip inaccessible subfolders without failing the entire share browse
        }
      }
    };

    await walkDir(subPath);

    try {
      await tree.disconnect();
    } catch {
      // ignore
    }
  } finally {
    try {
      await client.close();
    } catch {
      // ignore
    }
  }

  const activeSessionId = createOrUpdateSmbSession({
    sessionId: existing?.id,
    host,
    port,
    domain,
    username,
    password,
    share,
  });

  return {
    sessionId: activeSessionId,
    host,
    port,
    share,
    subPath,
    scannedDirs,
    truncated,
    items: collected,
  };
}

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
};

/**
 * Streams a single validated image file from an active opaque SMB session,
 * optionally transcoding to a crisp <=640px WebP thumbnail for responsive gallery scrolling.
 */
export async function readSmbShareImage(params: {
  sessionId: string;
  relativePath: string;
  thumbnail?: boolean;
}): Promise<{ buffer: Buffer; contentType: string; etag: string }> {
  const session = getSmbSession(params.sessionId);
  if (!session) {
    const err = new Error('SMB gallery session has expired or is invalid. Reconnect to your share.');
    (err as Error & { statusCode?: number }).statusCode = 401;
    throw err;
  }

  const safePath = normalizeSmbSubPath(params.relativePath);
  if (!safePath || !isSupportedGalleryImageFile({ name: safePath })) {
    const err = new Error('Unsupported or invalid SMB image path.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const { host, port } = assertValidSmbTarget(session.host, session.port);
  const share = normalizeSmbShareName(session.share);
  const { client, session: smbSession } = await createConnectedSmbClient({
    host,
    port,
    domain: session.domain,
    username: session.username,
    password: session.password,
  });

  try {
    const tree = await smbSession.connectTree(share);
    const smbFilePath = safePath.replace(/\//g, '\\');

    try {
      const stats = await tree.stats(smbFilePath);
      if (Number(stats?.endOfFile || 0) > MAX_SMB_READ_BYTES) {
        const err = new Error('SMB image exceeds 48 MB single-file streaming cap.');
        (err as Error & { statusCode?: number }).statusCode = 413;
        throw err;
      }
    } catch (statErr: unknown) {
      if ((statErr as { statusCode?: number })?.statusCode === 413) throw statErr;
      // Ignore stats error and fall through to readFile
    }

    const rawBuf = Buffer.from(await tree.readFile(smbFilePath));
    if (rawBuf.byteLength > MAX_SMB_READ_BYTES) {
      const err = new Error('SMB image exceeds 48 MB single-file streaming cap.');
      (err as Error & { statusCode?: number }).statusCode = 413;
      throw err;
    }

    const ext = path.extname(safePath).toLowerCase();
    const rawMime = MIME_BY_EXT[ext] || 'application/octet-stream';
    const isVectorOrAnimated = ext === '.svg' || ext === '.gif' || ext === '.ico';

    if (params.thumbnail && !isVectorOrAnimated) {
      try {
        const thumbBuf = await sharp(rawBuf, { animated: false })
          .rotate()
          .resize({
            width: 640,
            height: 640,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .webp({ quality: 82 })
          .toBuffer();

        const etag = `"smb-t-${crypto.createHash('sha1').update(thumbBuf).digest('hex').slice(0, 16)}"`;
        return { buffer: thumbBuf, contentType: 'image/webp', etag };
      } catch {
        // Fallback cleanly to original bytes if sharp cannot decode this exotic image variant
      }
    }

    const etag = `"smb-f-${crypto.createHash('sha1').update(rawBuf).digest('hex').slice(0, 16)}"`;
    return { buffer: rawBuf, contentType: rawMime, etag };
  } finally {
    try {
      await client.close();
    } catch {
      // ignore
    }
  }
}
