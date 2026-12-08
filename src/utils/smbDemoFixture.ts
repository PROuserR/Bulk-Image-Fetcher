'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ARTISTIC_SAMPLE_COLLECTION } from './artisticGalleryAssets';
import { buildFolderFileSignature, type FolderGalleryItem } from './folderGalleryLogic';
import {
  buildVirtualSmbDeviceDescriptor,
  type SmbShareProbeResult,
  type VirtualSmbDemoBundle,
} from './smbGalleryLogic';

/**
 * Builds deterministic preview fixtures representing a discovered SMB3 NAS on a studio LAN
 * so users in isolated cloud previews can inspect device discovery, share selection,
 * and full Online Gallery streaming workflows without physical LAN hardware.
 */
export function getVirtualSmbDemoExhibition(): VirtualSmbDemoBundle {
  const now = Date.now();
  const dayMs = 86_400_000;
  const device = buildVirtualSmbDeviceDescriptor();

  const curatedItems: FolderGalleryItem[] = ARTISTIC_SAMPLE_COLLECTION.map((bp, idx) => ({
    id: `smb_demo_curated_${idx + 1}`,
    filename: bp.filename,
    relativePath: `Curated_Atelier/${bp.subfolder}/${bp.filename}`,
    subfolder: bp.subfolder,
    previewUrl: bp.previewUrl,
    thumbnailUrl: bp.previewUrl,
    fileSignature: buildFolderFileSignature(
      `smb://Studio-NAS.local/Curated_Atelier/${bp.subfolder}/${bp.filename}`,
      bp.sizeBytes,
      1
    ),
    width: bp.width,
    height: bp.height,
    sizeBytes: bp.sizeBytes,
    lastModified: now - bp.lastModifiedOffsetDays * dayMs,
    format: bp.format,
    starred: Boolean(bp.starred),
    rotationDeg: 0,
  }));

  const portraitSelects: FolderGalleryItem[] = ARTISTIC_SAMPLE_COLLECTION.filter(
    (bp) => bp.subfolder === 'Atelier Portraits' || bp.subfolder === 'Architecture'
  ).map((bp, idx) => ({
    id: `smb_demo_selects_${idx + 1}`,
    filename: bp.filename,
    relativePath: `Editorial_Selects/${bp.subfolder}/${bp.filename}`,
    subfolder: bp.subfolder,
    previewUrl: bp.previewUrl,
    thumbnailUrl: bp.previewUrl,
    fileSignature: buildFolderFileSignature(
      `smb://Studio-NAS.local/Editorial_Selects/${bp.subfolder}/${bp.filename}`,
      bp.sizeBytes,
      2
    ),
    width: bp.width,
    height: bp.height,
    sizeBytes: bp.sizeBytes,
    lastModified: now - bp.lastModifiedOffsetDays * dayMs,
    format: bp.format,
    starred: true,
    rotationDeg: 0,
  }));

  const shares: SmbShareProbeResult[] = [
    {
      share: 'Curated_Atelier',
      accessible: true,
      sampleImageCount: curatedItems.length,
      sampleFolderCount: 4,
    },
    {
      share: 'Editorial_Selects',
      accessible: true,
      sampleImageCount: portraitSelects.length,
      sampleFolderCount: 2,
    },
  ];

  return {
    device,
    shares,
    itemsByShare: {
      Curated_Atelier: curatedItems,
      Editorial_Selects: portraitSelects,
    },
  };
}
