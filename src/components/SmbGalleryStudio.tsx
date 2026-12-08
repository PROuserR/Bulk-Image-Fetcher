'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownWideNarrow,
  ArrowUp,
  ArrowUpNarrowWide,
  CheckCircle2,
  Columns3,
  Download,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  FolderSearch,
  HardDrive,
  Layers,
  LayoutGrid,
  List as ListIcon,
  Loader2,
  Maximize,
  Minimize,
  Network,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Unplug,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  FolderGalleryItem,
  GalleryLayoutMode,
  GalleryOrientationFilter,
  GallerySortDirection,
  GallerySortField,
  buildUniqueFolderArchivePaths,
  computeProgressiveRenderCount,
  extractAvailableFormats,
  filterFolderGalleryItems,
  formatGalleryDate,
  formatMegapixels,
  getGridColumnClasses,
  getMasonryColumnClasses,
  hasActiveGalleryFilters,
  shouldStoreArchiveEntry,
  sortFolderGalleryItems,
  summarizeSelectionStats,
  summarizeSubfolders,
  toggleListSortColumn,
} from '../utils/folderGalleryLogic';
import {
  DEFAULT_COMMON_SMB_SHARES,
  formatSmbUncPath,
  mapSmbEntriesToGalleryItems,
  parseSmbConnectionInput,
  type SmbDiscoveredDevice,
  type SmbRemoteImageRecord,
  type SmbShareProbeResult,
} from '../utils/smbGalleryLogic';
import { getVirtualSmbDemoExhibition } from '../utils/smbDemoFixture';
import { resolveFolderItemBlob } from '../utils/folderThumbnailCache';
import { formatBytesCompact } from '../utils/imageTransformLogic';
import {
  classifyResolution,
  detectFormat,
  type ScrapedImage,
} from '../utils/scraperLogic';
import { FolderGalleryCard } from './FolderGalleryCard';
import { FolderLightboxModal } from './FolderLightboxModal';
import { useExplorerSelection } from '../hooks/useExplorerSelection';
import { MarqueeSelectionBox } from './MarqueeSelectionBox';

interface LanInterfaceInfo {
  name: string;
  ip: string;
  cidr: string;
  basePrefix: string;
}

interface SmbGalleryStudioProps {
  onNotify?: (msg: string) => void;
  onOpenLocalGallery?: () => void;
  onSendToImageEditor?: (images: ScrapedImage[]) => void;
  onSendToGifMaker?: (images: ScrapedImage[]) => void;
  onSendToHumanClassifier?: (images: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (images: ScrapedImage[]) => void;
  onSendToImageGen?: (target: ScrapedImage | ScrapedImage[]) => void;
  onStageInTray?: (images: ScrapedImage[]) => void;
}

function toScrapedImages(items: FolderGalleryItem[], shareLabel: string): ScrapedImage[] {
  return items.map((item) => ({
    id: item.id,
    thumbnailUrl: item.thumbnailUrl || item.previewUrl,
    fullUrl: item.previewUrl,
    altText: item.filename,
    filename: item.filename,
    format: detectFormat(item.filename),
    isUnshrunk: true,
    unshrinkMethod: `SMB Online Gallery (${shareLabel || 'NAS'})`,
    resolutionTier: classifyResolution(item.width, item.height),
    width: item.width,
    height: item.height,
  }));
}

export const SmbGalleryStudio: React.FC<SmbGalleryStudioProps> = ({
  onNotify,
  onOpenLocalGallery,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToHumanClassifier,
  onSendToGemmaCaptioner,
  onSendToImageGen,
  onStageInTray,
}) => {
  // Discovery & Connection State
  const [interfaces, setInterfaces] = useState<LanInterfaceInfo[]>([]);
  const [subnetCidr, setSubnetCidr] = useState<string>('');
  const [discoveredDevices, setDiscoveredDevices] = useState<SmbDiscoveredDevice[]>([]);
  const [scanSummaryText, setScanSummaryText] = useState<string>('');
  const [isDiscovering, setIsDiscovering] = useState<boolean>(false);

  const [uncInput, setUncInput] = useState<string>('');
  const [host, setHost] = useState<string>('');
  const [port, setPort] = useState<number>(445);
  const [share, setShare] = useState<string>('');
  const [subPath, setSubPath] = useState<string>('');
  const [domain, setDomain] = useState<string>('');
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [recursive, setRecursive] = useState<boolean>(true);

  const [probedShares, setProbedShares] = useState<SmbShareProbeResult[]>([]);
  const [isProbingShares, setIsProbingShares] = useState<boolean>(false);
  const [isConnecting, setIsConnecting] = useState<boolean>(false);
  const [smbError, setSmbError] = useState<string | null>(null);
  const [showConnectionWorkbench, setShowConnectionWorkbench] = useState<boolean>(true);

  // Connected Share & Gallery State
  const [sessionId, setSessionId] = useState<string>('');
  const [isVirtualDemo, setIsVirtualDemo] = useState<boolean>(false);
  const [connectedUnc, setConnectedUnc] = useState<string>('');
  const [connectedDialect, setConnectedDialect] = useState<string>('SMB2 / SMB3');
  const [items, setItems] = useState<FolderGalleryItem[]>([]);
  const [truncatedNotice, setTruncatedNotice] = useState<boolean>(false);

  // Gallery View, Filter, Sort & Selection State
  const [layoutMode, setLayoutMode] = useState<GalleryLayoutMode>('grid');
  const [gridZoom, setGridZoom] = useState<number>(3);
  const [gridFitMode, setGridFitMode] = useState<'cover' | 'contain'>('cover');
  const [sortField, setSortField] = useState<GallerySortField>('name');
  const [sortDirection, setSortDirection] = useState<GallerySortDirection>('asc');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [subfolderFilter, setSubfolderFilter] = useState<string>('all');
  const [formatFilter, setFormatFilter] = useState<string>('all');
  const [orientationFilter, setOrientationFilter] =
    useState<GalleryOrientationFilter>('all');
  const [favoritesOnly, setFavoritesOnly] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lightboxItemId, setLightboxItemId] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState<number>(60);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);

  const galleryContainerRef = useRef<HTMLDivElement | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const activeSessionIdRef = useRef<string>('');

  useEffect(() => {
    activeSessionIdRef.current = sessionId;
  }, [sessionId]);

  // Fetch detected LAN interfaces once on mount
  useEffect(() => {
    let cancelled = false;
    fetch('/api/smb/discover')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.interfaces)) return;
        setInterfaces(data.interfaces);
        if (data.interfaces[0]?.cidr) {
          setSubnetCidr((prev) => prev || data.interfaces[0].cidr);
        }
      })
      .catch(() => {
        // Silent best-effort interface probe
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Cleanup volatile server SMB session when component unmounts
  useEffect(() => {
    return () => {
      const sid = activeSessionIdRef.current;
      if (sid && !sid.startsWith('virtual-')) {
        void fetch(`/api/smb/file?sessionId=${encodeURIComponent(sid)}`, {
          method: 'DELETE',
        }).catch(() => {});
      }
    };
  }, []);

  const resetGalleryFilters = useCallback(() => {
    setSearchQuery('');
    setSubfolderFilter('all');
    setFormatFilter('all');
    setOrientationFilter('all');
    setFavoritesOnly(false);
  }, []);

  const handleUncInputChange = (val: string) => {
    setUncInput(val);
    setSmbError(null);
    const parsed = parseSmbConnectionInput(val);
    if (parsed.host) setHost(parsed.host);
    if (parsed.port) setPort(parsed.port);
    if (parsed.share) setShare(parsed.share);
    if (parsed.path !== undefined) setSubPath(parsed.path);
    if (parsed.username) setUsername(parsed.username);
  };

  const handleSelectDevice = (device: SmbDiscoveredDevice) => {
    setSmbError(null);
    setHost(device.ip || device.hostname);
    setPort(device.port || 445);
    setConnectedDialect(device.dialect || 'SMB2 / SMB3');
    setUncInput(
      formatSmbUncPath(device.ip || device.hostname, device.suggestedShares[0] || '')
    );

    if (device.discoverySource === 'virtual-demo') {
      const demo = getVirtualSmbDemoExhibition();
      setIsVirtualDemo(true);
      setProbedShares(demo.shares);
      if (!share || !demo.itemsByShare[share]) {
        setShare(demo.shares[0].share);
      }
      onNotify?.(`Selected ${device.hostname} (${device.dialect}).`);
      return;
    }

    setIsVirtualDemo(false);
    setProbedShares([]);
    if (!share && device.suggestedShares.length > 0) {
      setShare(device.suggestedShares[0]);
    }
    onNotify?.(`Selected ${device.hostname || device.ip} (${device.dialect}).`);
  };

  const handleScanLan = async () => {
    setIsDiscovering(true);
    setSmbError(null);
    setIsVirtualDemo(false);
    try {
      const res = await fetch('/api/smb/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subnetCidr: subnetCidr.trim() || undefined,
          port,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'LAN SMB discovery failed.');
      }

      const found: SmbDiscoveredDevice[] = Array.isArray(data.devices) ? data.devices : [];
      setDiscoveredDevices(found);
      if (Array.isArray(data.interfaces) && data.interfaces.length > 0) {
        setInterfaces(data.interfaces);
      }

      const scannedLabel =
        data.scannedSubnets?.length > 0
          ? `${data.scannedSubnets.join(', ')} (${data.scannedHostCount} hosts in ${data.durationMs} ms)`
          : `${data.scannedHostCount || 0} host(s) checked in ${data.durationMs} ms`;

      if (found.length > 0) {
        setScanSummaryText(`Found ${found.length} SMB device(s) on ${scannedLabel}`);
        handleSelectDevice(found[0]);
      } else {
        setScanSummaryText(
          `No external port 445 responders found on ${scannedLabel}. Connect by UNC/IP directly or test with Simulate Studio NAS.`
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'LAN SMB discovery failed.';
      setSmbError(msg);
      onNotify?.(msg);
    } finally {
      setIsDiscovering(false);
    }
  };

  const handleSimulateVirtualNas = () => {
    const demo = getVirtualSmbDemoExhibition();
    setSmbError(null);
    setIsVirtualDemo(true);
    setDiscoveredDevices([demo.device]);
    setScanSummaryText(
      `Simulated Studio LAN scan: discovered ${demo.device.hostname} (${demo.device.ip} · ${demo.device.dialect})`
    );
    setHost(demo.device.ip);
    setPort(demo.device.port);
    setConnectedDialect(demo.device.dialect);
    setProbedShares(demo.shares);
    setShare(demo.shares[0].share);
    setSubPath('');
    setUncInput(formatSmbUncPath(demo.device.ip, demo.shares[0].share));
    onNotify?.('Discovered Studio-NAS.local (SMB 3.1.1) with 2 media shares.');
  };

  const handleProbeShares = async () => {
    setSmbError(null);
    if (!host.trim()) {
      setSmbError('Enter an SMB host IP or hostname first.');
      return;
    }

    if (isVirtualDemo || host.trim() === '192.168.1.42') {
      const demo = getVirtualSmbDemoExhibition();
      if (host.trim() === demo.device.ip || host.trim().toLowerCase() === demo.device.hostname.toLowerCase()) {
        setIsVirtualDemo(true);
        setProbedShares(demo.shares);
        if (!share) setShare(demo.shares[0].share);
        onNotify?.(`Verified ${demo.shares.length} accessible SMB shares on Studio-NAS.local.`);
        return;
      }
    }

    setIsProbingShares(true);
    try {
      const candidateList = Array.from(
        new Set([share.trim(), ...DEFAULT_COMMON_SMB_SHARES].filter(Boolean))
      );
      const res = await fetch('/api/smb/shares', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: host.trim(),
          port,
          domain: domain.trim(),
          username: username.trim() || 'guest',
          password,
          candidateShares: candidateList,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not probe SMB shares on that device.');
      }

      const shares: SmbShareProbeResult[] = Array.isArray(data.shares) ? data.shares : [];
      const accessible = shares.filter((s) => s.accessible);
      setProbedShares(shares);
      if (accessible.length > 0 && !share.trim()) {
        setShare(accessible[0].share);
      }
      onNotify?.(
        accessible.length > 0
          ? `Found ${accessible.length} accessible share(s) on ${host.trim()}.`
          : `No common shares matched automatically—enter your exact share name manually.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'SMB share probe failed.';
      setSmbError(msg);
      onNotify?.(msg);
    } finally {
      setIsProbingShares(false);
    }
  };

  const handleConnectShare = async (shareOverride?: string) => {
    setSmbError(null);
    const activeShare = (shareOverride ?? share).trim();
    const activeHost = host.trim();

    if (!activeHost) {
      setSmbError('Enter a target SMB device IP or hostname.');
      return;
    }
    if (!activeShare) {
      setSmbError('Enter an SMB share name (e.g. Photos) or click Find Shares.');
      return;
    }

    if (shareOverride) setShare(shareOverride);
    setIsConnecting(true);

    try {
      // Serve virtual NAS exhibition cleanly if connected to the simulated NAS
      const demo = getVirtualSmbDemoExhibition();
      if (
        isVirtualDemo &&
        (activeHost === demo.device.ip ||
          activeHost.toLowerCase() === demo.device.hostname.toLowerCase()) &&
        demo.itemsByShare[activeShare]
      ) {
        let demoItems = demo.itemsByShare[activeShare];
        if (subPath.trim()) {
          const cleanFilter = subPath.trim().toLowerCase().replace(/\\/g, '/');
          demoItems = demoItems.filter((it) =>
            it.subfolder.toLowerCase().includes(cleanFilter)
          );
        }
        setSessionId(`virtual-${activeShare}`);
        setItems(demoItems);
        setConnectedUnc(formatSmbUncPath(demo.device.hostname, activeShare, subPath));
        setConnectedDialect(demo.device.dialect);
        setTruncatedNotice(false);
        setSelectedIds(new Set());
        setLightboxItemId(null);
        resetGalleryFilters();
        setVisibleLimit(60);
        setShowConnectionWorkbench(false);
        onNotify?.(`Mounted ${activeShare} from ${demo.device.hostname} (${demoItems.length} works).`);
        return;
      }

      const res = await fetch('/api/smb/browse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: activeHost,
          port,
          share: activeShare,
          subPath: subPath.trim(),
          domain: domain.trim(),
          username: username.trim() || 'guest',
          password,
          recursive,
          maxImages: 300,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to browse SMB share.');
      }

      const sid = String(data.sessionId || '');
      const records: SmbRemoteImageRecord[] = Array.isArray(data.items) ? data.items : [];
      const mapped = mapSmbEntriesToGalleryItems(records, {
        sessionId: sid,
        share: activeShare,
      });

      setSessionId(sid);
      setItems(mapped);
      setConnectedUnc(formatSmbUncPath(activeHost, activeShare, subPath));
      setTruncatedNotice(Boolean(data.truncated));
      setSelectedIds(new Set());
      setLightboxItemId(null);
      resetGalleryFilters();
      setVisibleLimit(60);
      setShowConnectionWorkbench(false);

      if (mapped.length === 0) {
        onNotify?.(`Connected to ${activeShare}, but no supported image files were found.`);
      } else {
        onNotify?.(
          `Mounted ${formatSmbUncPath(activeHost, activeShare)} (${mapped.length} images).`
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'SMB mount failed.';
      setSmbError(msg);
      onNotify?.(msg);
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnectShare = async () => {
    const sid = sessionId;
    if (sid && !sid.startsWith('virtual-')) {
      void fetch(`/api/smb/file?sessionId=${encodeURIComponent(sid)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
    setSessionId('');
    setItems([]);
    setConnectedUnc('');
    setSelectedIds(new Set());
    setLightboxItemId(null);
    resetGalleryFilters();
    setShowConnectionWorkbench(true);
    onNotify?.('Disconnected SMB network share session.');
  };

  const handleToggleStar = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, starred: !item.starred } : item))
    );
  }, []);

  const handleRotateItem = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, rotationDeg: (item.rotationDeg + 90) % 360 } : item
      )
    );
  }, []);

  const subfolders = useMemo(() => summarizeSubfolders(items), [items]);
  const availableFormats = useMemo(() => extractAvailableFormats(items), [items]);
  const starredCount = useMemo(() => items.filter((i) => i.starred).length, [items]);
  const totalBytes = useMemo(
    () => items.reduce((acc, it) => acc + (it.sizeBytes || 0), 0),
    [items]
  );

  const visibleItems = useMemo(() => {
    const filtered = filterFolderGalleryItems(items, {
      query: searchQuery,
      subfolder: subfolderFilter,
      formatFilter,
      orientation: orientationFilter,
      favoritesOnly,
    });
    return sortFolderGalleryItems(filtered, sortField, sortDirection);
  }, [
    items,
    searchQuery,
    subfolderFilter,
    formatFilter,
    orientationFilter,
    favoritesOnly,
    sortField,
    sortDirection,
  ]);

  const orderedVisibleIds = useMemo(() => visibleItems.map((it) => it.id), [visibleItems]);

  const {
    dragBox,
    activeModifier,
    isDraggingMarquee,
    handleContainerMouseDown,
    handleContainerClickCapture,
    handleExplorerItemClick,
  } = useExplorerSelection({
    orderedVisibleIds,
    selectedIds,
    setSelectedIds,
    containerRef: galleryContainerRef,
  });

  const handleToggleSelect = useCallback(
    (id: string, e?: React.MouseEvent) => {
      handleExplorerItemClick(id, e || { shiftKey: false, ctrlKey: false, metaKey: false });
    },
    [handleExplorerItemClick]
  );

  const renderedCount = useMemo(
    () => computeProgressiveRenderCount(visibleItems.length, visibleLimit, 60),
    [visibleItems.length, visibleLimit]
  );
  const renderedItems = useMemo(
    () => visibleItems.slice(0, renderedCount),
    [visibleItems, renderedCount]
  );
  const hasMoreToRender = renderedCount < visibleItems.length;

  useEffect(() => {
    if (!hasMoreToRender || typeof IntersectionObserver === 'undefined') return;
    const node = loadMoreSentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleLimit((prev) => prev + 60);
        }
      },
      { rootMargin: '400px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMoreToRender, layoutMode]);

  const activeLightboxItem = useMemo(
    () => (lightboxItemId ? visibleItems.find((it) => it.id === lightboxItemId) || null : null),
    [lightboxItemId, visibleItems]
  );

  const activeFiltersApplied = useMemo(
    () =>
      hasActiveGalleryFilters({
        query: searchQuery,
        subfolder: subfolderFilter,
        formatFilter,
        orientation: orientationFilter,
        favoritesOnly,
      }),
    [searchQuery, subfolderFilter, formatFilter, orientationFilter, favoritesOnly]
  );

  const selectionStats = useMemo(
    () => summarizeSelectionStats(items, selectedIds),
    [items, selectedIds]
  );

  const handleListColumnSort = useCallback(
    (clickedField: GallerySortField) => {
      const next = toggleListSortColumn(sortField, sortDirection, clickedField);
      setSortField(next.field);
      setSortDirection(next.direction);
    },
    [sortField, sortDirection]
  );

  const actionTargets = useMemo(() => {
    if (selectedIds.size > 0) {
      return visibleItems.filter((it) => selectedIds.has(it.id));
    }
    return visibleItems;
  }, [selectedIds, visibleItems]);

  const handleBatchRotateSelected = () => {
    if (actionTargets.length === 0) return;
    const targetSet = new Set(actionTargets.map((it) => it.id));
    setItems((prev) =>
      prev.map((it) =>
        targetSet.has(it.id) ? { ...it, rotationDeg: (it.rotationDeg + 90) % 360 } : it
      )
    );
    onNotify?.(`Rotated ${actionTargets.length} remote image(s) by 90°.`);
  };

  const handleBatchStarSelected = () => {
    if (actionTargets.length === 0) return;
    const targetSet = new Set(actionTargets.map((it) => it.id));
    const allStarred = actionTargets.every((it) => it.starred);
    setItems((prev) =>
      prev.map((it) => (targetSet.has(it.id) ? { ...it, starred: !allStarred } : it))
    );
  };

  const handleExportSelectionZip = async () => {
    if (actionTargets.length === 0 || isExportingZip) return;
    setIsExportingZip(true);
    try {
      const JSZip = (await import('jszip')).default;
      const zip = new JSZip();
      const archivePaths = buildUniqueFolderArchivePaths(actionTargets);
      let added = 0;

      for (let i = 0; i < actionTargets.length; i++) {
        const target = actionTargets[i];
        const blob = await resolveFolderItemBlob(target.id, target.previewUrl);
        if (!blob || blob.size === 0) continue;
        const entryPath = archivePaths[i] || target.filename;
        zip.file(entryPath, blob, {
          compression: shouldStoreArchiveEntry(entryPath) ? 'STORE' : 'DEFLATE',
        });
        added++;
      }

      if (added === 0) {
        onNotify?.('No readable image bytes could be streamed from the SMB share.');
        return;
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      const safeName = (share || 'smb_gallery').replace(/[^a-zA-Z0-9._-]+/g, '_');
      a.href = url;
      a.download = `${safeName}_${added}_smb_images.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      onNotify?.(`Exported ${added} SMB image(s) to ${safeName}_${added}_smb_images.zip.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'ZIP export failed.';
      onNotify?.(msg);
    } finally {
      setIsExportingZip(false);
    }
  };

  const accessibleShares = useMemo(
    () => probedShares.filter((s) => s.accessible),
    [probedShares]
  );

  const isConnected = Boolean(sessionId);

  return (
    <section aria-label="Online SMB Gallery Studio" className="space-y-5">
      {/* Studio Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 px-0.5">
        <div className="space-y-1 min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
            Online SMB Gallery
          </h1>
          <p className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 leading-relaxed break-words">
            {isConnected ? (
              <>
                {connectedUnc} · {connectedDialect} · {visibleItems.length}
                {visibleItems.length !== items.length ? ` of ${items.length}` : ''} images ·{' '}
                {subfolders.length} folder{subfolders.length === 1 ? '' : 's'}
                {totalBytes > 0 ? ` · ${formatBytesCompact(totalBytes)}` : ''}
                {starredCount > 0 ? ` · ${starredCount} starred` : ''}
                {truncatedNotice ? ' · Capped at 300' : ''}
              </>
            ) : (
              'SMB2 / SMB3 · Port 445 · LAN Device Discovery · Stream & Curate Remote NAS Shares'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenLocalGallery && (
            <button
              type="button"
              onClick={onOpenLocalGallery}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Local Folder</span>
            </button>
          )}

          {isConnected && (
            <>
              <button
                type="button"
                onClick={() => setShowConnectionWorkbench((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Server className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{showConnectionWorkbench ? 'Hide Devices' : 'Switch Share'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleConnectShare()}
                disabled={isConnecting}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isConnecting ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>

              <button
                type="button"
                onClick={handleDisconnectShare}
                aria-label="Disconnect SMB share"
                className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Unplug className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Discovery & SMB Connection Workbench */}
      {(!isConnected || showConnectionWorkbench) && (
        <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl divide-y divide-[#E2E2DF]/75 dark:divide-white/[0.06] overflow-hidden">
          {/* Section 1: Network Device Discovery */}
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <h2 className="text-sm sm:text-base font-display font-bold text-[#111113] dark:text-[#F4F4F6]">
                  1. Discover Devices on Your Network
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Probes local IPv4 subnets on TCP port 445 (SMB2/SMB3 Negotiate) and listens for mDNS{' '}
                  <span className="font-mono">_smb._tcp.local</span> responders.
                </p>
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                <div className="flex items-center gap-1.5">
                  <label htmlFor="smb-subnet-input" className="sr-only">
                    LAN Subnet CIDR
                  </label>
                  <input
                    id="smb-subnet-input"
                    type="text"
                    value={subnetCidr}
                    onChange={(e) => setSubnetCidr(e.target.value)}
                    placeholder="192.168.1.0/24"
                    aria-label="LAN Subnet CIDR"
                    className="w-36 h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleScanLan}
                  disabled={isDiscovering}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isDiscovering ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Network className="w-3.5 h-3.5" />
                  )}
                  <span>{isDiscovering ? 'Probing 445...' : 'Scan LAN'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSimulateVirtualNas}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.12] hover:border-blue-500/60 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Simulate Studio NAS</span>
                </button>
              </div>
            </div>

            {(interfaces.length > 0 || scanSummaryText) && (
              <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                {interfaces.length > 0 && (
                  <span>
                    Active LAN: {interfaces.map((i) => `${i.name} (${i.ip})`).join(' · ')}
                  </span>
                )}
                {interfaces.length > 0 && scanSummaryText && <span aria-hidden="true"> · </span>}
                {scanSummaryText && <span>{scanSummaryText}</span>}
              </p>
            )}

            {discoveredDevices.length > 0 ? (
              <div
                data-testid="smb-discovered-devices"
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
              >
                {discoveredDevices.map((dev) => {
                  const isSelectedDev =
                    host === dev.ip || host.toLowerCase() === dev.hostname.toLowerCase();
                  return (
                    <div
                      key={dev.id}
                      data-testid="smb-device-card"
                      className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                        isSelectedDev
                          ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
                          : 'border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4]/70 dark:bg-[#09090B]/55'
                      }`}
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <HardDrive className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                            <h3 className="text-xs sm:text-sm font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                              {dev.hostname || dev.ip}
                            </h3>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                            {dev.latencyMs} ms
                          </span>
                        </div>
                        <p className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 truncate">
                          {dev.ip || dev.hostname}:{dev.port} · {dev.dialect} ·{' '}
                          {dev.signingRequired
                            ? 'Signing Required'
                            : dev.signingEnabled
                              ? 'Signing Supported'
                              : 'Open LAN'}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#E2E2DF]/70 dark:border-white/[0.06]">
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {dev.suggestedShares.slice(0, 2).join(', ')}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSelectDevice(dev)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            isSelectedDev
                              ? 'bg-blue-600 text-white'
                              : 'bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500'
                          }`}
                        >
                          {isSelectedDev ? 'Selected' : 'Use Device'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[#D5D5D0] dark:border-white/[0.12] bg-[#F6F6F4]/60 dark:bg-[#09090B]/45 px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Run <span className="font-semibold text-[#111113] dark:text-[#F4F4F6]">Scan LAN</span> on a local network with a Mac, Windows share, Samba server, or NAS—or click{' '}
                  <span className="font-semibold text-[#111113] dark:text-[#F4F4F6]">Simulate Studio NAS</span> to preview an SMB 3.1.1 device right now.
                </p>
              </div>
            )}
          </div>

          {/* Section 2: Share Credentials & Mount Form */}
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h2 className="text-sm sm:text-base font-display font-bold text-[#111113] dark:text-[#F4F4F6]">
                  2. Authenticate &amp; Mount SMB Share
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>
                    Credentials live only in temporary server RAM per session and are never placed in URLs or browser storage.
                  </span>
                </p>
              </div>
            </div>

            {/* Quick UNC / URI Paste Row */}
            <div>
              <label
                htmlFor="smb-unc-input"
                className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5"
              >
                Quick UNC or SMB Address (auto-fills fields below)
              </label>
              <input
                id="smb-unc-input"
                type="text"
                value={uncInput}
                onChange={(e) => handleUncInputChange(e.target.value)}
                placeholder="smb://192.168.1.42/Curated_Atelier  or  \\Studio-NAS.local\Photos\2026"
                className="w-full h-9 px-3.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {/* Structured Host / Port / Share / Subfolder + Auth Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="lg:col-span-2">
                <label
                  htmlFor="smb-host-input"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
                >
                  Host or LAN IP
                </label>
                <input
                  id="smb-host-input"
                  type="text"
                  value={host}
                  onChange={(e) => {
                    setHost(e.target.value);
                    setSmbError(null);
                  }}
                  placeholder="192.168.1.42 or Studio-NAS.local"
                  className="w-full h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="smb-port-select"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
                >
                  Port
                </label>
                <select
                  id="smb-port-select"
                  value={port}
                  onChange={(e) => setPort(Number(e.target.value))}
                  className="w-full h-9 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value={445}>445 (SMB2/3)</option>
                  <option value={139}>139 (NetBIOS)</option>
                  <option value={4445}>4445 (Custom Tunnel)</option>
                </select>
              </div>

              <div className="lg:col-span-2">
                <label
                  htmlFor="smb-share-input"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
                >
                  Share Name
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="smb-share-input"
                    type="text"
                    value={share}
                    onChange={(e) => {
                      setShare(e.target.value);
                      setSmbError(null);
                    }}
                    placeholder="Photos"
                    className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={handleProbeShares}
                    disabled={isProbingShares || !host.trim()}
                    className="h-9 px-3 rounded-xl bg-[#EEEEEC] dark:bg-[#18181D] border border-[#D5D5D0] dark:border-white/[0.14] hover:border-blue-500/60 disabled:opacity-50 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isProbingShares ? 'Probing...' : 'Find Shares'}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="smb-subpath-input"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
                >
                  Subfolder (Optional)
                </label>
                <input
                  id="smb-subpath-input"
                  type="text"
                  value={subPath}
                  onChange={(e) => setSubPath(e.target.value)}
                  placeholder="2026/Atrium"
                  className="w-full h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="lg:col-span-2">
                <label
                  htmlFor="smb-username-input"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
                >
                  Username (leave blank for Guest)
                </label>
                <input
                  id="smb-username-input"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="guest"
                  className="w-full h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="lg:col-span-2">
                <label
                  htmlFor="smb-password-input"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="smb-password-input"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-9 pl-3 pr-9 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="smb-domain-input"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
                >
                  Domain / Workgroup
                </label>
                <input
                  id="smb-domain-input"
                  type="text"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  placeholder="WORKGROUP"
                  className="w-full h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-end">
                <label className="inline-flex items-center gap-2 h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-[#111113] dark:text-[#F4F4F6] cursor-pointer w-full">
                  <input
                    type="checkbox"
                    checked={recursive}
                    onChange={(e) => setRecursive(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span>Include subfolders</span>
                </label>
              </div>
            </div>

            {/* Discovered Accessible Shares Bar */}
            {accessibleShares.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Accessible shares:
                </span>
                {accessibleShares.map((s) => {
                  const active = share === s.share;
                  return (
                    <button
                      key={s.share}
                      type="button"
                      onClick={() => handleConnectShare(s.share)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#111113] dark:bg-white text-white dark:text-[#111113]'
                          : 'bg-[#EEEEEC] dark:bg-[#18181D] text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500 border border-[#E2E2DF] dark:border-white/[0.08]'
                      }`}
                    >
                      <FolderSearch className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>{s.share}</span>
                      <span className="font-mono tabular-nums opacity-75">
                        ({s.sampleImageCount} img · {s.sampleFolderCount} dir)
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {smbError && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 dark:border-red-500/40 bg-red-50/70 dark:bg-red-950/25 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
              >
                {smbError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                {host.trim() && share.trim()
                  ? `Target: ${formatSmbUncPath(host, share, subPath)}`
                  : 'Select a discovered device or enter host + share name'}
              </span>

              <button
                type="button"
                onClick={() => handleConnectShare()}
                disabled={isConnecting || !host.trim() || !share.trim()}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isConnecting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>{isConnecting ? 'Mounting SMB Share...' : 'Connect & Open Online Gallery'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Connected Online Gallery Content */}
      {isConnected && items.length > 0 && (
        <>
          <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl divide-y divide-[#E2E2DF]/70 dark:divide-white/[0.06] overflow-hidden">
            {/* Subfolder Album Tabs */}
            {subfolders.length > 1 && subfolders.length <= 12 && (
              <div
                role="tablist"
                aria-label="Filter remote share by subfolder"
                className="px-3.5 py-2 flex items-center gap-1.5 overflow-x-auto bg-[#F6F6F4]/50 dark:bg-white/[0.01]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={subfolderFilter === 'all'}
                  onClick={() => setSubfolderFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    subfolderFilter === 'all'
                      ? 'bg-[#111113] dark:bg-white text-white dark:text-[#111113]'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  All <span className="font-mono tabular-nums opacity-75">({items.length})</span>
                </button>
                {subfolders.map((sf) => {
                  const active = subfolderFilter === sf.name;
                  return (
                    <button
                      key={sf.name}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSubfolderFilter(sf.name)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#111113] dark:bg-white text-white dark:text-[#111113]'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      {sf.name}{' '}
                      <span className="font-mono tabular-nums opacity-75">({sf.count})</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Row 1: Search, Filters, Sort, Zoom & Layout Switch */}
            <div className="p-3 sm:px-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0 basis-full xl:basis-auto">
                <div className="relative w-full sm:w-52 lg:w-60">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search photos or folder..."
                    aria-label="Search remote SMB images"
                    className="w-full h-8.5 pl-8 pr-7 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {subfolders.length > 12 && (
                  <select
                    aria-label="Filter by subfolder"
                    value={subfolderFilter}
                    onChange={(e) => setSubfolderFilter(e.target.value)}
                    className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 max-w-[160px]"
                  >
                    <option value="all">All Folders ({items.length})</option>
                    {subfolders.map((sf) => (
                      <option key={sf.name} value={sf.name}>
                        {sf.name} ({sf.count})
                      </option>
                    ))}
                  </select>
                )}

                {availableFormats.length > 1 && (
                  <select
                    aria-label="Filter by image format"
                    value={formatFilter}
                    onChange={(e) => setFormatFilter(e.target.value)}
                    className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="all">All Formats</option>
                    {availableFormats.map((fmt) => (
                      <option key={fmt} value={fmt}>
                        {fmt}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Filter by orientation"
                  value={orientationFilter}
                  onChange={(e) =>
                    setOrientationFilter(e.target.value as GalleryOrientationFilter)
                  }
                  className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="all">All Ratios</option>
                  <option value="landscape">Landscape</option>
                  <option value="portrait">Portrait</option>
                  <option value="square">Square</option>
                </select>

                <button
                  type="button"
                  onClick={() => setFavoritesOnly((prev) => !prev)}
                  aria-pressed={favoritesOnly}
                  aria-label="Filter starred favorites"
                  className={`h-8.5 inline-flex items-center gap-1.5 px-2.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    favoritesOnly
                      ? 'bg-amber-500 border-amber-500 text-white'
                      : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 hover:border-amber-400'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-white' : ''}`} />
                  <span className="font-mono tabular-nums">{starredCount}</span>
                </button>

                {activeFiltersApplied && (
                  <button
                    type="button"
                    onClick={resetGalleryFilters}
                    aria-label="Reset all gallery filters"
                    className="h-8.5 inline-flex items-center gap-1 px-2.5 rounded-xl text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                <div className="flex items-center">
                  <select
                    aria-label="Sort SMB gallery by"
                    value={sortField}
                    onChange={(e) => setSortField(e.target.value as GallerySortField)}
                    className="h-8.5 px-2.5 rounded-l-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="name">Name</option>
                    <option value="date">Date</option>
                    <option value="size">Size</option>
                    <option value="resolution">Resolution</option>
                    <option value="aspect">Aspect Ratio</option>
                    <option value="folder">Folder</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))
                    }
                    aria-label={`Sort direction: ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
                    className="h-8.5 inline-flex items-center gap-1 px-2.5 rounded-r-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-l-0 border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-[#111113] dark:text-[#F4F4F6] hover:bg-[#EEEEEC] dark:hover:bg-[#18181D] transition-colors cursor-pointer"
                  >
                    {sortDirection === 'asc' ? (
                      <ArrowUpNarrowWide className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    ) : (
                      <ArrowDownWideNarrow className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    )}
                    <span className="hidden sm:inline">
                      {sortDirection === 'asc' ? 'Asc' : 'Desc'}
                    </span>
                  </button>
                </div>

                {layoutMode !== 'list' && (
                  <div className="flex items-center gap-1 px-2 h-8.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setGridZoom((z) => Math.max(1, z - 1))}
                      aria-label="Smaller thumbnails"
                      className="text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="range"
                      min={1}
                      max={5}
                      step={1}
                      value={gridZoom}
                      onChange={(e) => setGridZoom(Number(e.target.value))}
                      aria-label="Thumbnail zoom size"
                      className="w-12 sm:w-14 accent-blue-600 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => setGridZoom((z) => Math.min(5, z + 1))}
                      aria-label="Larger thumbnails"
                      className="text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {layoutMode === 'grid' && (
                  <button
                    type="button"
                    onClick={() =>
                      setGridFitMode((m) => (m === 'cover' ? 'contain' : 'cover'))
                    }
                    aria-label={`Thumbnail framing: ${gridFitMode}`}
                    className="h-8.5 inline-flex items-center gap-1 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-[#111113] dark:text-[#F4F4F6] hover:bg-[#EEEEEC] dark:hover:bg-[#18181D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {gridFitMode === 'cover' ? (
                      <Maximize className="w-3.5 h-3.5 text-zinc-500" />
                    ) : (
                      <Minimize className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    )}
                    <span>{gridFitMode === 'cover' ? 'Fill' : 'Fit'}</span>
                  </button>
                )}

                <div
                  role="group"
                  aria-label="SMB gallery layout mode"
                  className="inline-flex p-0.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] shrink-0"
                >
                  {(
                    [
                      { id: 'grid', label: 'Grid', icon: LayoutGrid },
                      { id: 'masonry', label: 'Masonry', icon: Columns3 },
                      { id: 'list', label: 'List', icon: ListIcon },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => {
                    const active = layoutMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setLayoutMode(id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-[#1E1E26] text-[#111113] dark:text-white shadow-xs'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Row 2: Curation, Studio Handoffs & ZIP Export */}
            <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-[#F6F6F4]/60 dark:bg-white/[0.015]">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    const visibleIds = visibleItems.map((i) => i.id);
                    const allSelected =
                      visibleIds.length > 0 &&
                      visibleIds.every((id) => selectedIds.has(id));
                    if (allSelected) {
                      setSelectedIds(new Set());
                    } else {
                      setSelectedIds(new Set(visibleIds));
                    }
                  }}
                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {visibleItems.length > 0 &&
                  visibleItems.every((it) => selectedIds.has(it.id))
                    ? `Deselect All (${visibleItems.length})`
                    : `Select Visible (${visibleItems.length})`}
                </button>

                {selectionStats.count > 0 && (
                  <>
                    <span
                      data-testid="smb-selection-summary"
                      className="text-zinc-600 dark:text-zinc-300 font-mono tabular-nums text-[11px]"
                    >
                      · {selectionStats.count} selected
                      {selectionStats.totalBytes > 0
                        ? ` (${formatBytesCompact(selectionStats.totalBytes)})`
                        : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set())}
                      className="text-zinc-500 hover:text-[#111113] dark:hover:text-white font-medium cursor-pointer"
                    >
                      Clear
                    </button>
                  </>
                )}

                <span aria-hidden="true" className="hidden sm:inline text-zinc-300 dark:text-zinc-700">
                  ·
                </span>

                <button
                  type="button"
                  onClick={handleBatchStarSelected}
                  disabled={actionTargets.length === 0}
                  className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-amber-600 dark:hover:text-amber-400 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Star className="w-3.5 h-3.5 text-amber-500" />
                  <span>Star</span>
                </button>

                <button
                  type="button"
                  onClick={handleBatchRotateSelected}
                  disabled={actionTargets.length === 0}
                  className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Rotate 90°</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mr-0.5">
                  Send {selectedIds.size > 0 ? selectedIds.size : `visible (${actionTargets.length})`} to:
                </span>

                {onStageInTray && (
                  <button
                    type="button"
                    disabled={actionTargets.length === 0}
                    onClick={() => onStageInTray(toScrapedImages(actionTargets, share))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>+ Tray</span>
                  </button>
                )}

                {onSendToImageEditor && (
                  <button
                    type="button"
                    disabled={actionTargets.length === 0}
                    onClick={() => onSendToImageEditor(toScrapedImages(actionTargets, share))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Edit Photo</span>
                  </button>
                )}

                {onSendToGifMaker && (
                  <button
                    type="button"
                    disabled={actionTargets.length === 0}
                    onClick={() => onSendToGifMaker(toScrapedImages(actionTargets, share))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>GIF89a</span>
                  </button>
                )}

                {onSendToHumanClassifier && (
                  <button
                    type="button"
                    disabled={actionTargets.length === 0}
                    onClick={() => onSendToHumanClassifier(toScrapedImages(actionTargets, share))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Face Sort</span>
                  </button>
                )}

                {onSendToGemmaCaptioner && (
                  <button
                    type="button"
                    disabled={actionTargets.length === 0}
                    onClick={() => onSendToGemmaCaptioner(toScrapedImages(actionTargets, share))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>AI Assistant</span>
                  </button>
                )}

                {onSendToImageGen && (
                  <button
                    type="button"
                    disabled={actionTargets.length === 0}
                    onClick={() => {
                      const converted = toScrapedImages(actionTargets, share);
                      onSendToImageGen(converted.length === 1 ? converted[0] : converted);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{actionTargets.length > 1 ? 'Batch AI Edit' : 'AI Edit'}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={actionTargets.length === 0 || isExportingZip}
                  onClick={handleExportSelectionZip}
                  className="inline-flex items-center gap-1.5 sm:ml-1.5 sm:pl-2 sm:border-l sm:border-[#E2E2DF] sm:dark:border-white/[0.08] px-2.5 py-1 rounded-lg bg-[#111113] dark:bg-white text-white dark:text-[#111113] hover:opacity-90 disabled:opacity-40 text-xs font-semibold transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isExportingZip ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>{isExportingZip ? 'Zipping...' : 'Export .ZIP'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Empty Filter State OR Marquee Gallery */}
          {visibleItems.length === 0 ? (
            <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm font-medium text-[#111113] dark:text-[#F4F4F6]">
                No remote photos match your current filter.
              </p>
              <button
                type="button"
                onClick={resetGalleryFilters}
                className="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div
              ref={galleryContainerRef}
              onMouseDown={handleContainerMouseDown}
              onClickCapture={handleContainerClickCapture}
              className="relative select-none"
            >
              <MarqueeSelectionBox
                box={dragBox}
                selectedCount={selectedIds.size}
                modifier={activeModifier}
              />
              {isDraggingMarquee && (
                <div className="fixed bottom-4 right-4 z-40 px-3 py-1.5 rounded-full bg-[#111113] text-white text-[11px] font-mono shadow-lg pointer-events-none">
                  Selecting ({selectedIds.size})
                </div>
              )}

              {layoutMode === 'grid' && (
                <div
                  data-testid="smb-gallery-grid"
                  className={`grid ${getGridColumnClasses(gridZoom)} gap-4`}
                >
                  {renderedItems.map((item, idx) => (
                    <FolderGalleryCard
                      key={item.id}
                      item={item}
                      cardIndex={idx}
                      variant="grid"
                      gridFitMode={gridFitMode}
                      isSelected={selectedIds.has(item.id)}
                      onOpenLightbox={setLightboxItemId}
                      onToggleSelect={handleToggleSelect}
                      onToggleStar={handleToggleStar}
                      onRotateItem={handleRotateItem}
                    />
                  ))}
                </div>
              )}

              {layoutMode === 'masonry' && (
                <div
                  data-testid="smb-gallery-masonry"
                  className={`${getMasonryColumnClasses(gridZoom)} gap-4`}
                >
                  {renderedItems.map((item, idx) => (
                    <FolderGalleryCard
                      key={item.id}
                      item={item}
                      cardIndex={idx}
                      variant="masonry"
                      gridFitMode={gridFitMode}
                      isSelected={selectedIds.has(item.id)}
                      onOpenLightbox={setLightboxItemId}
                      onToggleSelect={handleToggleSelect}
                      onToggleStar={handleToggleStar}
                      onRotateItem={handleRotateItem}
                    />
                  ))}
                </div>
              )}

              {layoutMode === 'list' && (
                <div
                  data-testid="smb-gallery-list"
                  className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl overflow-hidden"
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E2E2DF] dark:border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                          <th className="py-2.5 pl-4 pr-2 w-10">Sel</th>
                          {(
                            [
                              { id: 'name', label: 'File', extraClass: 'py-2.5 px-3' },
                              { id: 'folder', label: 'Subfolder', extraClass: 'py-2.5 px-3 hidden md:table-cell' },
                              { id: 'resolution', label: 'Format / Dimensions', extraClass: 'py-2.5 px-3 hidden sm:table-cell' },
                              { id: 'size', label: 'Size', extraClass: 'py-2.5 px-3 hidden lg:table-cell' },
                              { id: 'date', label: 'Modified', extraClass: 'py-2.5 px-3 hidden xl:table-cell' },
                            ] as const
                          ).map((col) => {
                            const active = sortField === col.id;
                            return (
                              <th key={col.id} className={col.extraClass}>
                                <button
                                  type="button"
                                  onClick={() => handleListColumnSort(col.id)}
                                  className={`inline-flex items-center gap-1 uppercase tracking-wider font-semibold hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer ${
                                    active ? 'text-blue-600 dark:text-blue-400' : ''
                                  }`}
                                >
                                  <span>{col.label}</span>
                                  {active &&
                                    (sortDirection === 'asc' ? (
                                      <ArrowUp className="w-3 h-3" />
                                    ) : (
                                      <ArrowDown className="w-3 h-3" />
                                    ))}
                                </button>
                              </th>
                            );
                          })}
                          <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E2DF]/70 dark:divide-white/[0.06] text-xs">
                        {renderedItems.map((item) => {
                          const selected = selectedIds.has(item.id);
                          return (
                            <tr
                              key={item.id}
                              data-selectable-id={item.id}
                              data-selected={selected ? 'true' : 'false'}
                              onClick={(e) => handleExplorerItemClick(item.id, e)}
                              className={`transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-blue-50/70 dark:bg-blue-950/30'
                                  : 'hover:bg-[#F6F6F4] dark:hover:bg-white/[0.03]'
                              }`}
                            >
                              <td className="py-2 pl-4 pr-2">
                                <input
                                  type="checkbox"
                                  checked={selected}
                                  onChange={() => handleToggleSelect(item.id)}
                                  onClick={(e) => e.stopPropagation()}
                                  aria-label={`Select ${item.filename}`}
                                  className="rounded border-zinc-300 dark:border-zinc-700 accent-blue-600 cursor-pointer"
                                />
                              </td>
                              <td className="py-2 px-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setLightboxItemId(item.id);
                                    }}
                                    className="w-11 h-8 rounded-md overflow-hidden bg-[#EEEEEC] dark:bg-[#09090B] shrink-0 cursor-zoom-in"
                                  >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={item.thumbnailUrl || item.previewUrl}
                                      alt={item.filename}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                      style={
                                        item.rotationDeg
                                          ? { transform: `rotate(${item.rotationDeg}deg)` }
                                          : undefined
                                      }
                                      loading="lazy"
                                      decoding="async"
                                    />
                                  </button>
                                  <span
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setLightboxItemId(item.id);
                                    }}
                                    className="font-semibold text-[#111113] dark:text-[#F4F4F6] truncate max-w-[220px] hover:underline cursor-pointer"
                                  >
                                    {item.filename}
                                  </span>
                                </div>
                              </td>
                              <td className="py-2 px-3 hidden md:table-cell font-mono text-zinc-500 dark:text-zinc-400">
                                {item.subfolder}
                              </td>
                              <td className="py-2 px-3 hidden sm:table-cell font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                                {item.format}
                                {item.width > 0 && item.height > 0 && (
                                  <span>
                                    {' '}· {item.width}×{item.height} ({formatMegapixels(item.width, item.height)})
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 hidden lg:table-cell font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                                {formatBytesCompact(item.sizeBytes)}
                              </td>
                              <td className="py-2 px-3 hidden xl:table-cell font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                                {formatGalleryDate(item.lastModified)}
                              </td>
                              <td className="py-2 pl-3 pr-4 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleRotateItem(item.id);
                                    }}
                                    aria-label={`Rotate ${item.filename} 90 degrees`}
                                    className="p-1.5 rounded-lg text-zinc-400 hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer"
                                  >
                                    <RotateCw className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleToggleStar(item.id);
                                    }}
                                    aria-label={`Star ${item.filename}`}
                                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                      item.starred
                                        ? 'text-amber-500'
                                        : 'text-zinc-400 hover:text-amber-500'
                                    }`}
                                  >
                                    <Star
                                      className={`w-3.5 h-3.5 ${item.starred ? 'fill-amber-500' : ''}`}
                                    />
                                  </button>
                                  {onSendToImageEditor && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onSendToImageEditor(toScrapedImages([item], share));
                                      }}
                                      aria-label={`Edit ${item.filename} in Photo Editor`}
                                      className="p-1.5 rounded-lg text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                                    >
                                      <SlidersHorizontal className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setLightboxItemId(item.id);
                                    }}
                                    className="px-2 py-1 rounded-lg bg-[#F6F6F4] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500 cursor-pointer"
                                  >
                                    Open
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {hasMoreToRender && (
                <div
                  ref={loadMoreSentinelRef}
                  className="pt-5 flex flex-col items-center justify-center gap-2 text-xs text-zinc-500 dark:text-zinc-400"
                >
                  <span className="font-mono tabular-nums">
                    Showing {renderedItems.length} of {visibleItems.length} remote images
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + 60)}
                    className="px-4 py-1.5 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] transition-colors cursor-pointer"
                  >
                    Load Next {Math.min(60, visibleItems.length - renderedItems.length)}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {isConnected && items.length === 0 && (
        <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
            No supported images found in {connectedUnc || share}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Enable subfolder scanning, verify read permissions, or pick a different share above.
          </p>
        </div>
      )}

      {activeLightboxItem && (
        <FolderLightboxModal
          item={activeLightboxItem}
          items={visibleItems}
          selectedIds={selectedIds}
          onClose={() => setLightboxItemId(null)}
          onSelectItem={(next) => setLightboxItemId(next.id)}
          onToggleSelect={(id) => handleToggleSelect(id)}
          onToggleStar={handleToggleStar}
          onRotateItem={handleRotateItem}
          onSendToImageEditor={
            onSendToImageEditor
              ? (it) => onSendToImageEditor(toScrapedImages([it], share))
              : undefined
          }
          onSendToGifMaker={
            onSendToGifMaker
              ? (it) => onSendToGifMaker(toScrapedImages([it], share))
              : undefined
          }
          onSendToHumanClassifier={
            onSendToHumanClassifier
              ? (it) => onSendToHumanClassifier(toScrapedImages([it], share))
              : undefined
          }
          onSendToGemmaCaptioner={
            onSendToGemmaCaptioner
              ? (it) => onSendToGemmaCaptioner(toScrapedImages([it], share))
              : undefined
          }
          onSendToImageGen={
            onSendToImageGen
              ? (it) => onSendToImageGen(toScrapedImages([it], share)[0])
              : undefined
          }
          onStageInTray={
            onStageInTray ? (it) => onStageInTray(toScrapedImages([it], share)) : undefined
          }
        />
      )}
    </section>
  );
};
