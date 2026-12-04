import * as cheerio from 'cheerio';
import type { ScrapedImage } from './scraperLogic.ts';
import { classifyResolution, detectFormat, extractFilename } from './scraperLogic.ts';
import type { ExtractionResult } from './htmlExtractor.ts';

export interface PicazorDetailAsset {
  url: string;
  thumbUrl?: string;
  width?: number;
  height?: number;
  photoId?: string;
  title?: string;
  altText?: string;
  filename: string;
  method: string;
}

const PICAZOR_RESERVED_SLUGS = new Set([
  'images',
  'videos',
  'albums',
  'reels',
  'discuss',
  'tags',
  'tag',
  'hot',
  'top',
  'search',
  'login',
  'signup',
  'register',
  'privacy-policy',
  'terms-of-service',
  'dmca-policy',
  'community-guidelines',
  'report-abuse',
  '2257',
  'go',
  'uploads',
  'page',
]);

const PICAZOR_LANG_PREFIX_REGEX = /^[a-z]{2}(?:-[a-z]{2})?$/i;

function unescapePicazorString(raw: string): string {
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

function parseJsonSafe(raw: string): any | null {
  if (!raw || !raw.trim()) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Detects Picazor's UK geo-block HTML interstitial page.
 */
export function isPicazorGeoBlockedHtml(html: string, responseUrl?: string): boolean {
  if (!html && !responseUrl) return false;
  const lower = (html || '').toLowerCase();
  return (
    lower.includes('picazor | access update') ||
    lower.includes('access disabled in the uk') ||
    lower.includes('new uk age verification laws')
  );
}

/**
 * Returns true for any picazor.com webpage or upload/CDN asset URL.
 */
export function isPicazorUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl, 'https://picazor.com');
    const host = parsed.hostname.toLowerCase();
    return host === 'picazor.com' || host.endsWith('.picazor.com');
  } catch {
    return /(?:^|\/\/)(?:[a-z0-9-]+\.)?picazor\.com(?:\/|$)/i.test(rawUrl);
  }
}

function getPicazorPathSegments(rawUrl: string): string[] {
  try {
    const parsed = new URL(rawUrl, 'https://picazor.com');
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length > 0 && PICAZOR_LANG_PREFIX_REGEX.test(segments[0])) {
      return segments.slice(1);
    }
    return segments;
  } catch {
    return [];
  }
}

/**
 * Extracts the numeric Picazor media ID from a detail URL (e.g. /en/katy-jo-raelyn-3/472 -> "472").
 */
export function extractPicazorPhotoId(rawUrl?: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const pathOnly = rawUrl.split('?')[0].split('#')[0];
  if (/picazor\.com/i.test(rawUrl) || pathOnly.startsWith('/')) {
    const segs = getPicazorPathSegments(rawUrl);
    if (segs.length === 2 && !PICAZOR_RESERVED_SLUGS.has(segs[0].toLowerCase()) && /^[0-9]{1,10}$/.test(segs[1])) {
      return segs[1];
    }
  }
  return null;
}

/**
 * Returns true when the URL points to an individual Picazor photo detail page (/en/<creator>/<id>).
 */
export function isPicazorDetailUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  if (!isPicazorUrl(rawUrl) && !rawUrl.startsWith('/')) return false;
  const segs = getPicazorPathSegments(rawUrl);
  if (segs.length !== 2) return false;
  if (PICAZOR_RESERVED_SLUGS.has(segs[0].toLowerCase())) return false;
  return /^[0-9]{1,10}$/.test(segs[1]);
}

/**
 * Returns true when the URL points to a Picazor creator gallery, album, or profile media page.
 */
export function isPicazorGalleryUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string' || !isPicazorUrl(rawUrl)) return false;
  if (isPicazorDetailUrl(rawUrl)) return false;
  const segs = getPicazorPathSegments(rawUrl);
  if (segs.length === 0) return false;
  if (PICAZOR_RESERVED_SLUGS.has(segs[0].toLowerCase())) return false;
  if (segs.length === 1) return true; // /en/<creator>
  const second = segs[1].toLowerCase();
  return second === 'images' || second === 'albums';
}

/**
 * Strips Picazor thumbnail/preview width prefixes (e.g. `300px_`, `800px_`) inside `/uploads/`
 * to recover the full-resolution master file URL.
 */
export function unshrinkPicazorImageUrl(url: string): {
  fullUrl: string;
  isUnshrunk: boolean;
  method: string;
} {
  if (!url || typeof url !== 'string') {
    return { fullUrl: url, isUnshrunk: false, method: 'none' };
  }
  const cleaned = url.trim();
  const isPicazorUpload =
    (/picazor\.com/i.test(cleaned) || cleaned.startsWith('/uploads/')) &&
    cleaned.includes('/uploads/');
  if (!isPicazorUpload) {
    return { fullUrl: cleaned, isUnshrunk: false, method: 'none' };
  }

  const sizedMatch = cleaned.match(
    /(\/uploads\/.*\/)(?:[0-9]{2,4}px)_([^/?#]+\.(?:jpg|jpeg|png|webp|avif))(\?.*)?$/i
  );
  if (sizedMatch) {
    const fullUrl = cleaned.replace(
      /(\/uploads\/.*\/)(?:[0-9]{2,4}px)_([^/?#]+\.(?:jpg|jpeg|png|webp|avif))(\?.*)?$/i,
      '$1$2$3'
    );
    return {
      fullUrl,
      isUnshrunk: true,
      method: 'Picazor Original Upload Path',
    };
  }

  return { fullUrl: cleaned, isUnshrunk: false, method: 'none' };
}

/**
 * Detects whether a Picazor upload URL is a downscaled `300px_` or `800px_` preview.
 */
export function isPicazorPreviewUrl(url?: string): boolean {
  if (!url) return false;
  return /\/uploads\/.*\/[0-9]{2,4}px_[^/?#]+\.(?:jpg|jpeg|png|webp|avif)/i.test(url);
}

/**
 * Normalizes a Picazor CDN asset URL onto WordPress Photon (`i0.wp.com`) strictly as a geo-block
 * fallback when direct egress from UK hosts receives HTTP 403/Access Disabled.
 */
export function buildPicazorPhotonFallbackUrl(imageUrl: string): string | null {
  if (!imageUrl || typeof imageUrl !== 'string') return null;
  try {
    const parsed = new URL(imageUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'picazor.com' && !host.endsWith('.picazor.com')) return null;
    if (!/^\/(?:uploads|images)\//i.test(parsed.pathname)) return null;
    return `https://i0.wp.com/${parsed.hostname}${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

function resolveAbsolutePicazorUrl(rawUrl: string, baseUrl: string): string {
  const unescaped = unescapePicazorString(rawUrl);
  try {
    const effectiveBase = isPicazorUrl(baseUrl) ? baseUrl : 'https://picazor.com/';
    return new URL(unescaped, effectiveBase).href;
  } catch {
    return unescaped;
  }
}

function buildPicazorFilename(
  photoId: string | null | undefined,
  imageUrl: string,
  fallbackIndex = 0
): string {
  const fmt = detectFormat(imageUrl);
  const ext = fmt === 'other' ? 'jpg' : fmt;
  const baseName = extractFilename(imageUrl, fallbackIndex, ext);
  if (!photoId) return baseName;
  if (baseName.startsWith(`${photoId}_`) || baseName.startsWith(`picazor_${photoId}_`)) {
    return baseName;
  }
  return `picazor_${photoId}_${baseName}`;
}

function isPicazorNonGalleryAsset(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes('/site-art/') ||
    lower.includes('/images/profiles/') ||
    lower.includes('/images/desktop-logo/') ||
    lower.includes('/images/mobile-logo/') ||
    lower.includes('/images/flags/') ||
    lower.includes('/images/logov3') ||
    lower.includes('favicon') ||
    lower.includes('.ico') ||
    lower.includes('tpd-b-24px.png')
  );
}

interface PicazorRscEntry {
  order?: number;
  path: string;
  width?: number;
  height?: number;
  mime?: string;
}

/**
 * Extracts Next.js RSC inline file metadata entries (`self.__next_f.push`) from Picazor HTML.
 */
function extractPicazorRscEntries(html: string): PicazorRscEntry[] {
  const results: PicazorRscEntry[] = [];
  if (!html || !html.includes('/uploads/')) return results;

  const normalized = html
    .replace(/\\"/g, '"')
    .replace(/\\\//g, '/')
    .replace(/\\u0026/gi, '&');

  // Pattern 1: Detail file object: "file":{"path":"/uploads/...","mime":"photo","order":472...}
  // Pattern 2: Card/cell data object: {"path":"/uploads/...","w":1365,"h":2048,"order":472}
  const objRegex =
    /\{[^{}]*"path"\s*:\s*"(\/uploads\/[^"]+\.(?:jpg|jpeg|png|webp|avif)(?:\?[^"]*)?)"[^{}]*\}/gi;
  let match: RegExpExecArray | null;
  while ((match = objRegex.exec(normalized)) !== null) {
    const block = match[0];
    const relPath = match[1];
    if (!relPath) continue;
    const orderMatch = block.match(/"order"\s*:\s*([0-9]{1,10})/);
    const wMatch = block.match(/"w"\s*:\s*([0-9]{2,5})/);
    const hMatch = block.match(/"h"\s*:\s*([0-9]{2,5})/);
    const mimeMatch = block.match(/"mime"\s*:\s*"([^"]+)"/);
    if (mimeMatch?.[1] && mimeMatch[1] !== 'photo' && mimeMatch[1] !== 'image') {
      continue;
    }
    results.push({
      path: relPath,
      order: orderMatch ? parseInt(orderMatch[1], 10) : undefined,
      width: wMatch ? parseInt(wMatch[1], 10) : undefined,
      height: hMatch ? parseInt(hMatch[1], 10) : undefined,
      mime: mimeMatch?.[1],
    });
  }

  return results;
}

/**
 * Resolves full-resolution master URL & dimensions from a Picazor photo detail page
 * (e.g. `https://picazor.com/en/katy-jo-raelyn-3/472`).
 */
export function extractPicazorDetailFromHtml(
  html: string,
  pageUrl: string
): PicazorDetailAsset | null {
  if (!html || isPicazorGeoBlockedHtml(html, pageUrl)) return null;

  const isPicazorCtx =
    isPicazorDetailUrl(pageUrl) ||
    (isPicazorUrl(pageUrl) && (html.includes('data-media-download') || html.includes('mainEntityOfPage'))) ||
    (html.includes('picazor.com/uploads/') && html.includes('data-media-download'));

  if (!isPicazorCtx) return null;

  const $ = cheerio.load(html);
  const pagePhotoId = extractPicazorPhotoId(pageUrl);
  const pageTitle = $('title').first().text().trim() || pageUrl;

  // 1. Explicit download link/button href/data attribute (e.g. <a href="..." download> or data-download-url)
  let explicitDownloadUrl = '';
  $(
    'a[download][href], a[data-download-url], a[data-full-url], a[href*="/uploads/"][href*="download"], button[data-download-url], [data-media-download][data-url], [data-media-download][href]'
  ).each((_, el) => {
    const $el = $(el);
    const cand =
      $el.attr('data-download-url') ||
      $el.attr('data-url') ||
      $el.attr('data-full-url') ||
      $el.attr('href') ||
      '';
    if (cand && /\.(?:jpg|jpeg|png|webp|avif)(?:\?.*)?$/i.test(cand) && !isPicazorNonGalleryAsset(cand)) {
      explicitDownloadUrl = resolveAbsolutePicazorUrl(cand, pageUrl);
      return false;
    }
  });

  if (!explicitDownloadUrl) {
    $('a[href]').each((_, el) => {
      const $a = $(el);
      const href = ($a.attr('href') || '').trim();
      const label = `${$a.text()} ${$a.attr('aria-label') || ''} ${$a.attr('title') || ''}`.toLowerCase();
      if (
        href &&
        (label.includes('download') || label.includes('original') || label.includes('full')) &&
        /\.(?:jpg|jpeg|png|webp|avif)(?:\?.*)?$/i.test(href.split('?')[0]) &&
        !isPicazorNonGalleryAsset(href)
      ) {
        explicitDownloadUrl = resolveAbsolutePicazorUrl(href, pageUrl);
        return false;
      }
    });
  }

  // 2. JSON-LD ImageObject (`contentUrl` matches the exact full-res download file + width/height)
  let jsonLdCandidate: {
    url: string;
    thumbUrl?: string;
    width?: number;
    height?: number;
    name?: string;
  } | null = null;

  $('script[type="application/ld+json"]').each((_, el) => {
    const parsed = parseJsonSafe($(el).text());
    if (!parsed || typeof parsed !== 'object') return;
    const nodes = Array.isArray(parsed) ? parsed : [parsed];
    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue;
      if (node['@type'] === 'ImageObject' && typeof node.contentUrl === 'string') {
        const entityUrl = String(node.mainEntityOfPage || node.url || '');
        const matchesId = pagePhotoId && entityUrl.includes(`/${pagePhotoId}`);
        if (matchesId || node.representativeOfPage || !jsonLdCandidate) {
          jsonLdCandidate = {
            url: resolveAbsolutePicazorUrl(node.contentUrl, pageUrl),
            thumbUrl:
              typeof node.thumbnailUrl === 'string'
                ? resolveAbsolutePicazorUrl(node.thumbnailUrl, pageUrl)
                : undefined,
            width: typeof node.width === 'number' ? node.width : undefined,
            height: typeof node.height === 'number' ? node.height : undefined,
            name: typeof node.name === 'string' ? node.name : undefined,
          };
          if (matchesId) return false;
        }
      }
    }
  });

  // 3. RSC Next.js inline payload (`file: { path, w, h, order }`)
  const rscEntries = extractPicazorRscEntries(html);
  const matchingRsc =
    (pagePhotoId
      ? rscEntries.find((r) => r.order === parseInt(pagePhotoId, 10) && !isPicazorPreviewUrl(r.path))
      : undefined) ||
    rscEntries.find((r) => !isPicazorPreviewUrl(r.path) && r.width && r.height) ||
    rscEntries.find((r) => !isPicazorPreviewUrl(r.path));

  // 4. OpenGraph / Twitter full-res meta tags
  const rawOgImg =
    $('meta[property="og:image:secure_url"]').attr('content') ||
    $('meta[property="og:image"]').attr('content') ||
    $('meta[name="twitter:image"]').attr('content') ||
    '';
  const ogWidth = parseInt($('meta[property="og:image:width"]').attr('content') || '', 10) || undefined;
  const ogHeight = parseInt($('meta[property="og:image:height"]').attr('content') || '', 10) || undefined;
  const validOgUrl =
    rawOgImg && !isPicazorNonGalleryAsset(rawOgImg) && rawOgImg.includes('/uploads/')
      ? resolveAbsolutePicazorUrl(rawOgImg, pageUrl)
      : '';

  // 5. Main viewer DOM image (`img[src*="/uploads/800px_"]` or largest non-sidebar `img`)
  let viewerImgUrl = '';
  let viewerThumbUrl = '';
  let viewerWidth: number | undefined;
  let viewerHeight: number | undefined;
  let viewerAlt = '';

  const $figureImg = $('figure img[src*="/uploads/"], main img[src*="/uploads/"]').first();
  const $fallbackMainImg =
    $figureImg.length > 0
      ? $figureImg
      : $('img[src*="/uploads/800px_"]').first().length > 0
        ? $('img[src*="/uploads/800px_"]').first()
        : $('img[src*="/uploads/"]').first();

  if ($fallbackMainImg.length > 0) {
    const rawSrc =
      $fallbackMainImg.attr('data-original') ||
      $fallbackMainImg.attr('data-src') ||
      $fallbackMainImg.attr('src') ||
      '';
    if (rawSrc && !isPicazorNonGalleryAsset(rawSrc)) {
      const absThumb = resolveAbsolutePicazorUrl(rawSrc, pageUrl);
      viewerThumbUrl = absThumb;
      viewerImgUrl = unshrinkPicazorImageUrl(absThumb).fullUrl;
      viewerWidth = parseInt($fallbackMainImg.attr('width') || '', 10) || undefined;
      viewerHeight = parseInt($fallbackMainImg.attr('height') || '', 10) || undefined;
      viewerAlt = $fallbackMainImg.attr('alt') || '';
    }
  }

  const ld = jsonLdCandidate as {
    url: string;
    thumbUrl?: string;
    width?: number;
    height?: number;
    name?: string;
  } | null;

  const rscUrl = matchingRsc ? resolveAbsolutePicazorUrl(matchingRsc.path, pageUrl) : '';
  const bestUrl =
    explicitDownloadUrl ||
    ld?.url ||
    rscUrl ||
    validOgUrl ||
    viewerImgUrl;

  if (!bestUrl || isPicazorNonGalleryAsset(bestUrl)) {
    return null;
  }

  const finalUrl = unshrinkPicazorImageUrl(bestUrl).fullUrl;
  const width = ld?.width || matchingRsc?.width || ogWidth || viewerWidth;
  const height = ld?.height || matchingRsc?.height || ogHeight || viewerHeight;
  const altText = ld?.name || viewerAlt || pageTitle;
  const methodSuffix = width && height ? ` (${width}×${height})` : '';

  return {
    url: finalUrl,
    thumbUrl: viewerThumbUrl || ld?.thumbUrl || finalUrl,
    width,
    height,
    photoId: pagePhotoId || undefined,
    title: ld?.name || pageTitle,
    altText,
    filename: buildPicazorFilename(pagePhotoId, finalUrl, 0),
    method: explicitDownloadUrl
      ? `Picazor Download Button Master${methodSuffix}`
      : `Picazor Detail Download Master${methodSuffix}`,
  };
}

/**
 * Reconstructs the canonical Picazor webpage URL from pasted HTML (canonical link, og:url,
 * JSON-LD root entity URL, or pagination links) when the caller left the URL input blank.
 */
export function inferPicazorPageUrlFromHtml(html: string, currentUrl?: string): string | null {
  if (currentUrl && isPicazorUrl(currentUrl)) return currentUrl;
  if (!html || isPicazorGeoBlockedHtml(html, currentUrl)) return null;

  const looksLikePicazor =
    html.includes('picazor.com') ||
    (html.includes('/uploads/') &&
      (html.includes('data-media-download') ||
        html.includes('300px_') ||
        html.includes('800px_')));
  if (!looksLikePicazor) return null;

  const $ = cheerio.load(html);

  const normalizeCandidate = (raw?: string | null): string | null => {
    const val = unescapePicazorString(raw || '');
    if (!val) return null;
    if (val.startsWith('http://') || val.startsWith('https://')) {
      return isPicazorUrl(val) ? val : null;
    }
    if (val.startsWith('/')) {
      return `https://picazor.com${val}`;
    }
    return null;
  };

  // 1. Canonical / OpenGraph meta tags
  const canonical = normalizeCandidate($('link[rel="canonical"]').attr('href'));
  if (canonical) return canonical;

  const ogUrl = normalizeCandidate($('meta[property="og:url"]').attr('content'));
  if (ogUrl) return ogUrl;

  // 2. Top-level JSON-LD document url / mainEntityOfPage
  let jsonLdPageUrl: string | null = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    const parsed = parseJsonSafe($(el).text());
    if (!parsed || typeof parsed !== 'object') return;
    const nodes = Array.isArray(parsed) ? parsed : [parsed];
    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue;
      const cand = normalizeCandidate(
        typeof node.url === 'string'
          ? node.url
          : typeof node.mainEntityOfPage === 'string'
            ? node.mainEntityOfPage
            : ''
      );
      if (cand) {
        jsonLdPageUrl = cand;
        return false;
      }
    }
  });
  if (jsonLdPageUrl) return jsonLdPageUrl;

  // 3. Pagination links (e.g. /en/katy-jo-raelyn-3/images/page/2 -> https://picazor.com/en/katy-jo-raelyn-3/images)
  let inferredFromPager: string | null = null;
  $('a[href]').each((_, el) => {
    const rawHref = ($(el).attr('href') || '').trim();
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;
    try {
      const resolved = new URL(rawHref, 'https://picazor.com');
      if (!isPicazorUrl(resolved.href)) return;
      const pageMatch = resolved.pathname.replace(/\/+$/, '').match(/^(.+)\/page\/([0-9]+)$/i);
      if (pageMatch && pageMatch[1]) {
        inferredFromPager = `https://picazor.com${pageMatch[1]}`;
        return false;
      }
    } catch {}
  });
  if (inferredFromPager) return inferredFromPager;

  return null;
}

/**
 * Discovers all remaining pagination URLs (`/images/page/2..N` or `/albums/.../page/2..N`)
 * from a Picazor gallery/album HTML page.
 */
export function extractPicazorPaginationUrls(
  html: string,
  currentUrl: string,
  maxExtraPages = 30
): string[] {
  if (!html || !currentUrl || !isPicazorUrl(currentUrl) || isPicazorDetailUrl(currentUrl)) {
    return [];
  }

  let parsedCurrent: URL;
  try {
    parsedCurrent = new URL(currentUrl);
  } catch {
    return [];
  }

  const cleanCurrentPath = parsedCurrent.pathname.replace(/\/+$/, '');
  const currentPageMatch = cleanCurrentPath.match(/^(.*)\/page\/([0-9]+)$/i);
  const currentPageNum = currentPageMatch
    ? parseInt(currentPageMatch[2], 10)
    : parseInt(parsedCurrent.searchParams.get('page') || '1', 10) || 1;

  // Avoid recursive fan-out if caller explicitly requested a subpage >= 2
  if (currentPageNum >= 2) {
    return [];
  }

  const baseGalleryPath = currentPageMatch ? currentPageMatch[1] : cleanCurrentPath;
  const $ = cheerio.load(html);

  let maxDiscoveredPage = 1;
  let detectedStyle: 'path' | 'query' = 'path';

  $('a[href]').each((_, el) => {
    const rawHref = ($(el).attr('href') || '').trim();
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;
    try {
      const resolved = new URL(rawHref, parsedCurrent.href);
      if (!isPicazorUrl(resolved.href)) return;
      const cleanPath = resolved.pathname.replace(/\/+$/, '');

      const pathPageMatch = cleanPath.match(/^(.+)\/page\/([0-9]+)$/i);
      if (pathPageMatch && pathPageMatch[1].toLowerCase() === baseGalleryPath.toLowerCase()) {
        const n = parseInt(pathPageMatch[2], 10);
        if (!isNaN(n) && n > maxDiscoveredPage && n <= 500) {
          maxDiscoveredPage = n;
          detectedStyle = 'path';
        }
        return;
      }

      if (cleanPath.toLowerCase() === baseGalleryPath.toLowerCase() && resolved.searchParams.has('page')) {
        const n = parseInt(resolved.searchParams.get('page') || '', 10);
        if (!isNaN(n) && n > maxDiscoveredPage && n <= 500) {
          maxDiscoveredPage = n;
          detectedStyle = 'query';
        }
      }
    } catch {}
  });

  if (maxDiscoveredPage <= 1) return [];

  const cap = Math.min(maxDiscoveredPage, 1 + Math.max(0, maxExtraPages));
  const urls: string[] = [];
  for (let p = 2; p <= cap; p++) {
    const next = new URL(parsedCurrent.href);
    next.hash = '';
    if (detectedStyle === 'path') {
      next.pathname = `${baseGalleryPath}/page/${p}`;
    } else {
      next.searchParams.set('page', String(p));
    }
    urls.push(next.href);
  }
  return urls;
}

/**
 * Extracts gallery images (or single detail full-resolution asset) from Picazor HTML.
 * Returns null if the input is not a Picazor webpage/snippet.
 */
export function extractPicazorImagesFromHtml(
  html: string,
  pageUrl: string
): ExtractionResult | null {
  if (!html || isPicazorGeoBlockedHtml(html, pageUrl)) return null;

  const isPicazorCtx =
    isPicazorUrl(pageUrl) ||
    html.includes('picazor.com/') ||
    (html.includes('/uploads/') && (html.includes('data-media-download') || html.includes('300px_') || html.includes('800px_')));

  if (!isPicazorCtx) return null;

  const $ = cheerio.load(html);
  const pageTitle = $('title').first().text().trim() || pageUrl;

  // Case 1: Single photo detail page (e.g. https://picazor.com/en/katy-jo-raelyn-3/472)
  const ldRawText = $('script[type="application/ld+json"]').text();
  const hasCollectionJsonLd =
    ldRawText.includes('"hasPart"') ||
    ldRawText.includes('"associatedMedia"') ||
    ldRawText.includes('"ImageGallery"') ||
    ldRawText.includes('"ProfilePage"');
  const isExplicitDetailPage =
    isPicazorDetailUrl(pageUrl) ||
    (!isPicazorGalleryUrl(pageUrl) &&
      !hasCollectionJsonLd &&
      html.includes('data-media-download') &&
      ldRawText.includes('"ImageObject"'));

  if (isExplicitDetailPage) {
    const detail = extractPicazorDetailFromHtml(html, pageUrl);
    if (detail) {
      const fmt = detectFormat(detail.url);
      const resolvedFmt = fmt === 'other' ? 'jpg' : fmt;
      const singleImg: ScrapedImage = {
        id: 'img_1',
        thumbnailUrl: detail.thumbUrl || detail.url,
        fullUrl: detail.url,
        isUnshrunk: true,
        unshrinkMethod: detail.method,
        altText: detail.altText || pageTitle,
        format: resolvedFmt,
        width: detail.width,
        height: detail.height,
        aspectRatio: computeAspectRatio(detail.width, detail.height),
        resolutionTier: classifyResolution(detail.width, detail.height),
        filename: detail.filename,
        sourceContext: 'Picazor Photo Detail',
        linkedPageUrl: isPicazorDetailUrl(pageUrl) ? pageUrl : undefined,
        deepScraped: true,
      };
      return {
        url: pageUrl,
        pageTitle,
        images: [singleImg],
        stats: {
          totalFound: 1,
          unshrunkCount: 1,
          formats: { [resolvedFmt]: 1 },
        },
      };
    }
  }

  // Case 2: Gallery / Album / Creator images page
  const foundImages: ScrapedImage[] = [];
  const seenKeys = new Set<string>();
  const formats: Record<string, number> = {};
  let unshrunkCount = 0;

  // Build lookup maps from JSON-LD + Next.js RSC + DOM thumbnails so each item carries exact master URL, thumb URL, dimensions, & detail page URL.
  const domItemsById = new Map<
    string,
    {
      linkedPageUrl?: string;
      thumbUrl?: string;
      altText?: string;
      width?: number;
      height?: number;
    }
  >();

  $('a[href]').each((_, aEl) => {
    const $a = $(aEl);
    const rawHref = ($a.attr('href') || '').trim();
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;
    if ($a.closest('header, nav, footer').length > 0) return;

    const absHref = resolveAbsolutePicazorUrl(rawHref, pageUrl);
    const photoId = extractPicazorPhotoId(absHref);
    if (!photoId) return;

    const $img = $a.find('img').first();
    const rawThumb =
      $img.attr('data-original') ||
      $img.attr('data-src') ||
      $img.attr('src') ||
      '';
    if (!rawThumb || isPicazorNonGalleryAsset(rawThumb)) return;

    const absThumb = resolveAbsolutePicazorUrl(rawThumb, pageUrl);
    if (!absThumb.includes('/uploads/')) return;

    const wAttr = parseInt($img.attr('width') || '', 10);
    const hAttr = parseInt($img.attr('height') || '', 10);
    // Gallery <img> tags have card attributes width="392" height="550" for 300px_ thumbnails; only trust > 640 unless overridden later
    domItemsById.set(photoId, {
      linkedPageUrl: absHref,
      thumbUrl: absThumb,
      altText: $img.attr('alt') || $a.attr('title') || undefined,
      width: !isNaN(wAttr) && wAttr > 640 ? wAttr : undefined,
      height: !isNaN(hAttr) && hAttr > 640 ? hAttr : undefined,
    });
  });

  const rscByOrder = new Map<string, PicazorRscEntry>();
  for (const rsc of extractPicazorRscEntries(html)) {
    if (rsc.order !== undefined) {
      rscByOrder.set(String(rsc.order), rsc);
    }
  }

  const appendGalleryImage = (entry: {
    photoId?: string;
    fullUrl: string;
    thumbUrl?: string;
    linkedPageUrl?: string;
    altText?: string;
    width?: number;
    height?: number;
    isMasterConfirmed: boolean;
    method: string;
  }) => {
    if (!entry.fullUrl || isPicazorNonGalleryAsset(entry.fullUrl)) return;
    const cleanFull = unshrinkPicazorImageUrl(entry.fullUrl).fullUrl;
    const dedupeKey = entry.photoId ? `pz:${entry.photoId}` : `url:${cleanFull}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);

    const fmt = detectFormat(cleanFull);
    const resolvedFmt = fmt === 'other' ? 'jpg' : fmt;
    formats[resolvedFmt] = (formats[resolvedFmt] || 0) + 1;
    unshrunkCount++;

    const filename = buildPicazorFilename(entry.photoId, cleanFull, foundImages.length);

    foundImages.push({
      id: `img_${foundImages.length + 1}`,
      thumbnailUrl: entry.thumbUrl || cleanFull,
      fullUrl: cleanFull,
      isUnshrunk: true,
      unshrinkMethod: entry.method,
      altText: entry.altText || filename,
      format: resolvedFmt,
      width: entry.width,
      height: entry.height,
      aspectRatio: computeAspectRatio(entry.width, entry.height),
      resolutionTier: classifyResolution(entry.width, entry.height),
      filename,
      sourceContext: 'Picazor Gallery',
      linkedPageUrl: entry.linkedPageUrl,
      deepScraped: entry.isMasterConfirmed,
    });
  };

  // Priority A: Structured JSON-LD (`ProfilePage.hasPart` or `ImageGallery.associatedMedia`)
  $('script[type="application/ld+json"]').each((_, el) => {
    const parsed = parseJsonSafe($(el).text());
    if (!parsed || typeof parsed !== 'object') return;
    const nodes = Array.isArray(parsed) ? parsed : [parsed];
    for (const node of nodes) {
      const items = [
        ...(Array.isArray(node?.hasPart) ? node.hasPart : []),
        ...(Array.isArray(node?.associatedMedia) ? node.associatedMedia : []),
      ];
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const contentUrl = typeof item.contentUrl === 'string' ? item.contentUrl : '';
        if (!contentUrl || isPicazorNonGalleryAsset(contentUrl)) continue;
        const absFull = resolveAbsolutePicazorUrl(contentUrl, pageUrl);
        const itemPageUrl =
          typeof item.url === 'string' ? resolveAbsolutePicazorUrl(item.url, pageUrl) : undefined;
        const photoId = extractPicazorPhotoId(itemPageUrl || '') || undefined;
        const domMeta = photoId ? domItemsById.get(photoId) : undefined;
        const rscMeta = photoId ? rscByOrder.get(photoId) : undefined;

        appendGalleryImage({
          photoId,
          fullUrl: absFull,
          thumbUrl: domMeta?.thumbUrl || absFull,
          linkedPageUrl: domMeta?.linkedPageUrl || itemPageUrl,
          altText: item.name || domMeta?.altText,
          width: rscMeta?.width || (typeof item.width === 'number' ? item.width : undefined),
          height: rscMeta?.height || (typeof item.height === 'number' ? item.height : undefined),
          isMasterConfirmed: !isPicazorPreviewUrl(absFull),
          method: 'Picazor Gallery Full-Res Master',
        });
      }
    }
  });

  // Priority B: Next.js RSC items not already added via JSON-LD
  for (const [orderStr, rsc] of rscByOrder.entries()) {
    if (seenKeys.has(`pz:${orderStr}`)) continue;
    const absFull = resolveAbsolutePicazorUrl(rsc.path, pageUrl);
    const domMeta = domItemsById.get(orderStr);
    appendGalleryImage({
      photoId: orderStr,
      fullUrl: absFull,
      thumbUrl: domMeta?.thumbUrl || absFull,
      linkedPageUrl: domMeta?.linkedPageUrl,
      altText: domMeta?.altText,
      width: rsc.width,
      height: rsc.height,
      isMasterConfirmed: !isPicazorPreviewUrl(absFull),
      method: 'Picazor Gallery Full-Res Master',
    });
  }

  // Priority C: DOM gallery tiles not already captured
  for (const [photoId, domMeta] of domItemsById.entries()) {
    if (seenKeys.has(`pz:${photoId}`)) continue;
    const thumbOrSrc = domMeta.thumbUrl || '';
    if (!thumbOrSrc) continue;
    const unshrunk = unshrinkPicazorImageUrl(thumbOrSrc);
    appendGalleryImage({
      photoId,
      fullUrl: unshrunk.fullUrl,
      thumbUrl: thumbOrSrc,
      linkedPageUrl: domMeta.linkedPageUrl,
      altText: domMeta.altText,
      width: domMeta.width,
      height: domMeta.height,
      isMasterConfirmed: false, // Allow detail page verification if no JSON-LD/RSC master confirmed it
      method: unshrunk.isUnshrunk ? unshrunk.method : 'Picazor Gallery Preview',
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
      unshrunkCount,
      formats,
    },
  };
}
