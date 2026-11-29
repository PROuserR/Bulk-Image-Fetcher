import * as cheerio from 'cheerio';
import type { ScrapedImage } from './scraperLogic.ts';
import { classifyResolution, detectFormat, extractFilename } from './scraperLogic.ts';
import type { ExtractionResult } from './htmlExtractor.ts';

export interface GettyDetailAsset {
  url: string;
  thumbUrl?: string;
  width?: number;
  height?: number;
  assetId?: string;
  title?: string;
  altText?: string;
  filename: string;
  method: string;
}

function unescapeGettyUrl(raw: string): string {
  return (raw || '')
    .replace(/\\u0026/gi, '&')
    .replace(/\\\//g, '/')
    .replace(/&amp;/g, '&')
    .trim();
}

function computeAspectRatio(width?: number, height?: number): string | undefined {
  if (!width || !height || width <= 0 || height <= 0) return undefined;
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(width, height);
  return `${width / d}:${height / d}`;
}

/**
 * Returns true for any Getty Images webpage or media CDN URL across all regional TLDs.
 */
export function isGettyImagesUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl, 'https://www.gettyimages.com');
    const host = parsed.hostname.toLowerCase();
    return /(?:^|\.)gettyimages\.(?:com|ae|co\.uk|ca|de|fr|es|it|nl|co\.jp|com\.au|com\.br|com\.mx|dk|fi|ie|in|no|nz|pt|se|ch|at|be)$/i.test(
      host
    );
  } catch {
    return /gettyimages\./i.test(rawUrl);
  }
}

/**
 * Returns true when a URL points to a Getty Images asset detail page (/detail/.../<assetId>).
 */
export function isGettyDetailUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  if (!isGettyImagesUrl(rawUrl) && !rawUrl.startsWith('/detail/')) return false;
  const pathOnly = rawUrl.split('?')[0].split('#')[0];
  return /\/detail\/.+\/[0-9]{5,14}\/?$/i.test(pathOnly);
}

/**
 * Extracts the numeric Getty asset ID from a /detail/ URL or media.gettyimages.com/id/<id>/ URL.
 */
export function extractGettyAssetId(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const pathOnly = rawUrl.split('?')[0].split('#')[0];
  const detailMatch = pathOnly.match(/\/detail\/.+\/([0-9]{5,14})\/?$/i);
  if (detailMatch?.[1]) return detailMatch[1];
  const mediaMatch = pathOnly.match(/\/id\/([0-9]{5,14})(?:\/|$)/i);
  if (mediaMatch?.[1]) return mediaMatch[1];
  return null;
}

/**
 * Maps Cloudflare-restricted regional Getty hosts (e.g. gettyimages.com) to the open .ae mirror
 * while preserving the exact pathname and search parameters.
 */
export function buildGettyMirrorFallbackUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (!isGettyImagesUrl(parsed.href)) return null;
    if (parsed.hostname.toLowerCase() === 'media.gettyimages.com') return null;
    if (parsed.hostname.toLowerCase().endsWith('.ae')) return null;
    parsed.hostname = 'www.gettyimages.ae';
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Detects Getty's stripped ~24KB shell returned to plain non-browser HTTP clients without Search/AssetDetail JSON.
 */
export function isGettyIncompleteShellHtml(html: string, url: string): boolean {
  if (!isGettyImagesUrl(url)) return false;
  if (!html || html.trim().length === 0) return true;
  const hasStructuredPayload =
    html.includes('data-component="Search"') ||
    html.includes('data-component="AssetDetail"') ||
    html.includes('highResCompUrl') ||
    html.includes('galleryHighResCompUrl');
  if (hasStructuredPayload) return false;
  const hasDetailAnchors = /href="[^"]*\/detail\/[^"]+\/[0-9]{5,14}"/i.test(html);
  return !hasDetailAnchors;
}

/**
 * Scales Getty's actualMaxDimensions into the delivered comp bounding box (e.g. s=2048x2048).
 */
export function computeGettyScaledDimensions(
  mediaUrl: string,
  maxDims?: { width?: number; height?: number } | string[] | null
): { width?: number; height?: number } {
  let boxW: number | undefined;
  let boxH: number | undefined;
  const sMatch = mediaUrl.match(/[?&]s=([0-9]{2,4})x([0-9]{2,4})(?:&|$)/i);
  if (sMatch) {
    boxW = parseInt(sMatch[1], 10);
    boxH = parseInt(sMatch[2], 10);
  }

  let maxW: number | undefined;
  let maxH: number | undefined;
  if (Array.isArray(maxDims)) {
    for (const line of maxDims) {
      if (typeof line !== 'string') continue;
      const pxMatch = line.match(/([0-9]{2,5})\s*x\s*([0-9]{2,5})\s*px/i);
      if (pxMatch) {
        maxW = parseInt(pxMatch[1], 10);
        maxH = parseInt(pxMatch[2], 10);
        break;
      }
    }
  } else if (maxDims && typeof maxDims === 'object') {
    if (typeof maxDims.width === 'number' && maxDims.width > 0) maxW = maxDims.width;
    if (typeof maxDims.height === 'number' && maxDims.height > 0) maxH = maxDims.height;
  }

  if (maxW && maxH) {
    if (boxW && boxH) {
      const scale = Math.min(1, boxW / maxW, boxH / maxH);
      return {
        width: Math.max(1, Math.round(maxW * scale)),
        height: Math.max(1, Math.round(maxH * scale)),
      };
    }
    return { width: maxW, height: maxH };
  }

  if (boxW && boxH) {
    return { width: boxW, height: boxH };
  }
  return {};
}

export function buildGettyFilename(
  assetId: string | null | undefined,
  mediaUrl: string,
  fallbackIndex = 0
): string {
  const fmt = detectFormat(mediaUrl);
  const ext = fmt === 'other' ? 'jpg' : fmt;
  const baseName = extractFilename(mediaUrl, fallbackIndex, ext);
  const id = assetId || extractGettyAssetId(mediaUrl);
  if (!id) return baseName;
  if (baseName.startsWith(`${id}_`) || baseName.startsWith(`getty_${id}_`)) {
    return baseName;
  }
  return `getty_${id}_${baseName}`;
}

function parseJsonSafe(raw: string): any | null {
  if (!raw || !raw.trim()) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function pickGettyDetailBestUrl(asset: any): { url: string; label: string } | null {
  if (!asset || typeof asset !== 'object') return null;

  const highResCandidates = [
    asset.highResCompUrl,
    asset.galleryHighResCompUrl,
    asset.largeMainImageURL,
    asset.deliveryUrls?.HighResComp,
    asset.deliveryUrls?.HighResCompWatermarked,
  ];
  for (const raw of highResCandidates) {
    if (typeof raw === 'string' && raw.trim()) {
      return { url: unescapeGettyUrl(raw), label: 'Getty Images 2048px High-Res Master' };
    }
  }

  const hd1024Candidates = [
    asset.galleryComp1024Url,
    asset.defaultMainImageURL,
    asset.deliveryUrls?.Comp1024,
    asset.deliveryUrls?.Comp1024Watermarked,
  ];
  for (const raw of hd1024Candidates) {
    if (typeof raw === 'string' && raw.trim()) {
      return { url: unescapeGettyUrl(raw), label: 'Getty Images 1024px Comp' };
    }
  }

  const fallbackCandidates = [
    asset.compUrl,
    asset.mainImageUrl,
    asset.deliveryUrls?.Comp,
    asset.deliveryUrls?.Thumb612,
    asset.thumbUrl,
  ];
  for (const raw of fallbackCandidates) {
    if (typeof raw === 'string' && raw.trim()) {
      return { url: unescapeGettyUrl(raw), label: 'Getty Images Preview Comp' };
    }
  }

  return null;
}

/**
 * Extracts the 2048px full-resolution master URL & pixel dimensions from a Getty Images detail page.
 */
export function extractGettyDetailFromHtml(
  html: string,
  pageUrl: string
): GettyDetailAsset | null {
  if (!html) return null;
  if (!isGettyImagesUrl(pageUrl) && !html.includes('AssetDetail') && !html.includes('highResCompUrl')) {
    return null;
  }

  const $ = cheerio.load(html);
  const pageAssetId = extractGettyAssetId(pageUrl);

  // 1. Primary path: structured JSON in <script type="application/json" data-component="AssetDetail">
  const assetDetailRaw = $('script[type="application/json"][data-component="AssetDetail"]')
    .first()
    .text();
  const detailJson = parseJsonSafe(assetDetailRaw);
  const asset = detailJson?.asset || detailJson;
  const picked = pickGettyDetailBestUrl(asset);

  if (picked?.url) {
    const assetId = String(asset?.assetId || asset?.id || pageAssetId || '') || undefined;
    const dims = computeGettyScaledDimensions(
      picked.url,
      asset?.actualMaxDimensions || asset?.maxDimensions
    );
    const thumbRaw =
      asset?.compUrl ||
      asset?.deliveryUrls?.Thumb612 ||
      asset?.thumbUrl ||
      picked.url;
    return {
      url: picked.url,
      thumbUrl: unescapeGettyUrl(thumbRaw),
      width: dims.width,
      height: dims.height,
      assetId,
      title: asset?.title || asset?.seoTitle || undefined,
      altText: asset?.seoCaption || asset?.localizedCaption || asset?.caption || asset?.title || undefined,
      filename: buildGettyFilename(assetId, picked.url, 0),
      method:
        dims.width && dims.height
          ? `${picked.label} (${dims.width}×${dims.height})`
          : picked.label,
    };
  }

  // 2. Fallback: raw JSON regex scan in case script attributes vary
  const rawMatch =
    html.match(/"highResCompUrl"\s*:\s*"([^"]+)"/) ||
    html.match(/"galleryHighResCompUrl"\s*:\s*"([^"]+)"/) ||
    html.match(/"HighResComp"\s*:\s*"([^"]+)"/) ||
    html.match(/"largeMainImageURL"\s*:\s*"([^"]+)"/);
  if (rawMatch?.[1]) {
    const resolvedUrl = unescapeGettyUrl(rawMatch[1]);
    const dims = computeGettyScaledDimensions(resolvedUrl);
    const assetId = pageAssetId || extractGettyAssetId(resolvedUrl) || undefined;
    return {
      url: resolvedUrl,
      width: dims.width,
      height: dims.height,
      assetId,
      filename: buildGettyFilename(assetId, resolvedUrl, 0),
      method: 'Getty Images 2048px High-Res Master',
    };
  }

  return null;
}

/**
 * Extracts additional Getty Search pagination URLs when the search spans multiple pages.
 * Keeps auto-pagination bounded so downstream detail-page resolution stays fast.
 */
export function extractGettyPaginationUrls(
  html: string,
  currentUrl: string,
  maxExtraPages?: number
): string[] {
  if (!html || !currentUrl || !isGettyImagesUrl(currentUrl) || isGettyDetailUrl(currentUrl)) {
    return [];
  }

  let parsedCurrent: URL;
  try {
    parsedCurrent = new URL(currentUrl);
  } catch {
    return [];
  }

  // Respect explicit ?page=N requests without fanning out across other pages
  if (parsedCurrent.searchParams.has('page')) {
    return [];
  }

  const $ = cheerio.load(html);
  const searchRaw = $('script[type="application/json"][data-component="Search"]').first().text();
  const searchJson = parseJsonSafe(searchRaw);
  const gallery = searchJson?.search?.gallery;
  if (!gallery) return [];

  const currentPage = Number(gallery.page) || 1;
  const lastPage = Number(gallery.lastPage) || 1;
  if (lastPage <= currentPage) return [];

  const cap =
    typeof maxExtraPages === 'number'
      ? maxExtraPages
      : lastPage <= 3
        ? 2
        : 1;

  const urls: string[] = [];
  for (let p = currentPage + 1; p <= Math.min(lastPage, currentPage + cap); p++) {
    const nextUrl = new URL(parsedCurrent.href);
    nextUrl.searchParams.set('page', String(p));
    urls.push(nextUrl.href);
  }
  return urls;
}

/**
 * Extracts gallery preview items (linked to /detail/... pages) OR a single full-res detail asset
 * from Getty Images HTML. Returns null when the input is not a Getty Images page.
 */
export function extractGettyImagesFromHtml(
  html: string,
  pageUrl: string
): ExtractionResult | null {
  if (!html) return null;

  const isGettyContext =
    isGettyImagesUrl(pageUrl) ||
    html.includes('data-component="Search"') ||
    html.includes('data-component="AssetDetail"') ||
    html.includes('media.gettyimages.com/id/');

  if (!isGettyContext) return null;

  const $ = cheerio.load(html);
  const pageTitle = $('title').first().text().trim() || pageUrl;

  // Case 1: Detail page (/detail/.../<id>)
  const detailAsset = extractGettyDetailFromHtml(html, pageUrl);
  if (detailAsset) {
    const fmt = detectFormat(detailAsset.url);
    const resolvedFmt = fmt === 'other' ? 'jpg' : fmt;
    const resolutionTier = classifyResolution(detailAsset.width, detailAsset.height);
    const singleImg: ScrapedImage = {
      id: 'img_1',
      thumbnailUrl: detailAsset.thumbUrl || detailAsset.url,
      fullUrl: detailAsset.url,
      isUnshrunk: detailAsset.url.includes('2048x2048') || detailAsset.url.includes('1024x1024'),
      unshrinkMethod: detailAsset.method,
      altText: detailAsset.altText || detailAsset.title || pageTitle,
      format: resolvedFmt,
      width: detailAsset.width,
      height: detailAsset.height,
      aspectRatio: computeAspectRatio(detailAsset.width, detailAsset.height),
      resolutionTier,
      filename: detailAsset.filename,
      sourceContext: 'Getty Images Asset Detail',
      linkedPageUrl: isGettyDetailUrl(pageUrl) ? pageUrl : undefined,
      deepScraped: true,
    };
    return {
      url: pageUrl,
      pageTitle,
      images: [singleImg],
      stats: {
        totalFound: 1,
        unshrunkCount: singleImg.isUnshrunk ? 1 : 0,
        formats: { [resolvedFmt]: 1 },
      },
    };
  }

  // Case 2: Search / Photos gallery JSON (<script type="application/json" data-component="Search">)
  const foundImages: ScrapedImage[] = [];
  const seenKeys = new Set<string>();
  const formats: Record<string, number> = {};

  const searchRaw = $('script[type="application/json"][data-component="Search"]').first().text();
  const searchJson = parseJsonSafe(searchRaw);
  const assets = searchJson?.search?.gallery?.assets;

  if (Array.isArray(assets) && assets.length > 0) {
    assets.forEach((asset: any, idx: number) => {
      if (!asset || typeof asset !== 'object') return;
      const rawThumb = typeof asset.thumbUrl === 'string' ? unescapeGettyUrl(asset.thumbUrl) : '';
      if (!rawThumb) return;

      const assetId = String(asset.assetId || asset.id || extractGettyAssetId(rawThumb) || '');
      const dedupeKey = assetId || rawThumb;
      if (seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);

      let linkedPageUrl: string | undefined;
      if (typeof asset.landingUrl === 'string' && asset.landingUrl.trim()) {
        try {
          linkedPageUrl = new URL(asset.landingUrl, pageUrl).href;
        } catch {
          linkedPageUrl = undefined;
        }
      }

      const fmt = detectFormat(rawThumb);
      const resolvedFmt = fmt === 'other' ? 'jpg' : fmt;
      formats[resolvedFmt] = (formats[resolvedFmt] || 0) + 1;

      const thumbW =
        typeof asset.maxDimensions?.width === 'number' ? asset.maxDimensions.width : undefined;
      const thumbH =
        typeof asset.maxDimensions?.height === 'number' ? asset.maxDimensions.height : undefined;
      const filename = buildGettyFilename(assetId, rawThumb, idx);

      foundImages.push({
        id: `img_${foundImages.length + 1}`,
        thumbnailUrl: rawThumb,
        fullUrl: rawThumb,
        isUnshrunk: false,
        unshrinkMethod: 'Getty Search Preview (Pending Detail Resolve)',
        altText: asset.altText || asset.seoCaption || asset.caption || asset.title || filename,
        format: resolvedFmt,
        width: thumbW,
        height: thumbH,
        aspectRatio: computeAspectRatio(thumbW, thumbH),
        resolutionTier: classifyResolution(thumbW, thumbH),
        filename,
        sourceContext: 'Getty Images Search Gallery',
        linkedPageUrl,
        deepScraped: false,
      });
    });
  }

  // Case 3: DOM fallback for pasted Getty search snippets without inline Search JSON
  if (foundImages.length === 0) {
    $('a[href*="/detail/"]').each((_, aEl) => {
      const $a = $(aEl);
      const rawHref = ($a.attr('href') || '').trim();
      const $img = $a.find('img').first();
      const rawSrc =
        $img.attr('src') || $img.attr('data-src') || $img.attr('data-original') || '';
      if (!rawHref || !rawSrc || !rawSrc.includes('media.gettyimages.com')) return;

      let resolvedDetailHref = rawHref;
      try {
        resolvedDetailHref = new URL(rawHref, pageUrl).href;
      } catch {}

      const resolvedSrc = unescapeGettyUrl(rawSrc);
      const assetId = extractGettyAssetId(resolvedDetailHref) || extractGettyAssetId(resolvedSrc) || '';
      const dedupeKey = assetId || resolvedSrc;
      if (seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);

      const fmt = detectFormat(resolvedSrc);
      const resolvedFmt = fmt === 'other' ? 'jpg' : fmt;
      formats[resolvedFmt] = (formats[resolvedFmt] || 0) + 1;

      const filename = buildGettyFilename(assetId, resolvedSrc, foundImages.length);
      const dims = computeGettyScaledDimensions(resolvedSrc);

      foundImages.push({
        id: `img_${foundImages.length + 1}`,
        thumbnailUrl: resolvedSrc,
        fullUrl: resolvedSrc,
        isUnshrunk: false,
        unshrinkMethod: 'Getty Search Preview (Pending Detail Resolve)',
        altText: $img.attr('alt') || $a.attr('aria-label') || filename,
        format: resolvedFmt,
        width: dims.width,
        height: dims.height,
        aspectRatio: computeAspectRatio(dims.width, dims.height),
        resolutionTier: classifyResolution(dims.width, dims.height),
        filename,
        sourceContext: 'Getty Images DOM Gallery',
        linkedPageUrl: resolvedDetailHref,
        deepScraped: false,
      });
    });
  }

  if (foundImages.length === 0) {
    return null;
  }

  return {
    url: pageUrl,
    pageTitle,
    images: foundImages,
    stats: {
      totalFound: foundImages.length,
      unshrunkCount: 0,
      formats,
    },
  };
}
